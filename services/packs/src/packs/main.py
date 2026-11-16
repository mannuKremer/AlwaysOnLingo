"""HTTP entry point. Run locally with: uv run uvicorn packs.main:app --reload"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from langsmith import traceable

from .access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from .catalog import Catalog, CatalogSource
from .config import Settings, get_settings
from .models import MeResponse, ModelWord, SuggestedWord, SuggestRequest, SuggestResponse
from .suggester import GeminiSuggester, Suggester, build_prompt
from .tracing import configure_tracing


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_tracing(get_settings())
    yield


app = FastAPI(
    title="AlwaysOnLingo packs",
    description="Turns what a user writes into words to learn, checked against the verified catalog.",
    version="0.1.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def strip_api_prefix(request: Request, call_next):
    """The web app calls /api/...: in development a proxy drops the prefix, but Firebase Hosting
    forwards the path unchanged. Both reach the same routes."""
    path = request.scope["path"]
    if path == "/api" or path.startswith("/api/"):
        request.scope["path"] = path[len("/api") :] or "/"
    return await call_next(request)


_catalog_source: CatalogSource | None = None
_suggester: Suggester | None = None


async def get_catalog(settings: Annotated[Settings, Depends(get_settings)]) -> Catalog:
    global _catalog_source
    if _catalog_source is None:
        _catalog_source = CatalogSource(settings.catalog_base_url, settings.catalog_ttl_seconds)
    try:
        return await _catalog_source.get()
    except Exception as error:
        # The catalog is required to verify words; without it, ask the client to try again later.
        raise HTTPException(503, f"Word catalog unavailable: {type(error).__name__}") from error


def get_suggester(settings: Annotated[Settings, Depends(get_settings)]) -> Suggester:
    global _suggester
    if _suggester is None:
        if not settings.gemini_api_key:
            raise HTTPException(503, "GEMINI_API_KEY is not set")
        _suggester = GeminiSuggester(settings.gemini_api_key, settings.gemini_model)
    return _suggester


def clamp_level(level: int) -> int:
    return min(3, max(1, level))


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/me", response_model=MeResponse)
async def me(caller: Annotated[Caller, Depends(get_caller)]) -> MeResponse:
    """The same checks as /suggest, without the quota: the web app asks it after sign in,
    so someone who is not invited learns it at once (403) instead of after their first message."""
    return MeResponse(caller=caller.id, daily_limit=caller.daily_limit)


@app.post("/suggest", response_model=SuggestResponse)
async def suggest(
    request: SuggestRequest,
    # The caller comes first, so a stranger is refused before anything else runs.
    caller: Annotated[Caller, Depends(get_caller)],
    store: Annotated[AccessStore | None, Depends(get_access_store)],
    settings: Annotated[Settings, Depends(get_settings)],
    catalog: Annotated[Catalog, Depends(get_catalog)],
    suggester: Annotated[Suggester, Depends(get_suggester)],
) -> SuggestResponse:
    for code in (request.target, request.helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if request.target == request.helper:
        raise HTTPException(422, "target and helper must differ")
    # Counted only when the request is valid and about to reach the model.
    await charge_quota(caller, store, settings.system_daily_limit)
    try:
        return await run_suggest(request, catalog, suggester)
    except Exception:
        # The model failed after the request was counted: the caller got nothing, so give it back.
        await refund_quota(caller, store)
        raise


def _request_only(inputs: dict) -> dict:
    # The catalog and the model client are big objects with nothing to read in a trace.
    return {"request": inputs.get("request")}


@traceable(name="suggest", process_inputs=_request_only)
async def run_suggest(request: SuggestRequest, catalog: Catalog, suggester: Suggester) -> SuggestResponse:
    """One traced request: build the prompt, ask the model, match its candidates against the catalog."""
    prompt = build_prompt(
        request.text,
        catalog.language_name(request.target),
        catalog.language_name(request.helper),
        request.level,
        request.count,
    )
    try:
        candidates = await suggester.suggest(prompt)
    except Exception as error:
        # The model provider is busy or failed: a 503 tells the client it may retry, unlike a 500.
        raise HTTPException(503, f"Language model unavailable ({suggester.model_name}): {error}") from error

    words = match_catalog(candidates, catalog, request.target, request.helper)[: request.count]
    from_catalog = sum(1 for w in words if w.verified)
    return SuggestResponse(
        words=words,
        from_catalog=from_catalog,
        generated=len(words) - from_catalog,
        model=suggester.model_name,
    )


def _without_catalog(inputs: dict) -> dict:
    return {k: v for k, v in inputs.items() if k != "catalog"}


@traceable(name="match_catalog", process_inputs=_without_catalog)
def match_catalog(
    candidates: list[ModelWord], catalog: Catalog, target: str, helper: str
) -> list[SuggestedWord]:
    """Retrieve first: a word already in the catalog keeps its verified translation."""
    words: list[SuggestedWord] = []
    seen: set[str] = set()
    track = (target, helper)
    for candidate in candidates:
        # Only a concept with both languages of the track can be shown; a form shared with a concept
        # that lacks one of them must not hide another concept that has both.
        concept = catalog.find(target, candidate.word, having=track) or catalog.find(
            "en", candidate.english, having=track
        )
        if concept:
            target_form = concept.forms[target]
            key = concept.id
            word = SuggestedWord(
                word=target_form.text,
                translation=concept.forms[helper].text,
                transliteration=target_form.transliterations.get(helper),
                level=concept.level or clamp_level(candidate.level),
                reason=candidate.reason,
                concept_id=concept.id,
                verified=True,
            )
        else:
            key = f"{target}:{candidate.word.casefold()}"
            word = SuggestedWord(
                word=candidate.word,
                translation=candidate.translation,
                level=clamp_level(candidate.level),
                reason=candidate.reason,
                verified=False,
            )
        if key in seen:
            continue
        seen.add(key)
        words.append(word)
    return words
