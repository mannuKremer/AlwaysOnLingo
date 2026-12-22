"""Words for what the user wrote: ask the model, then retrieve first from the verified catalog.
No HTTP here: the route in routes/words.py validates, counts the quota and answers."""

from langsmith import traceable

from .catalog import Catalog
from .errors import ModelUnavailable
from .models import ModelChatWord, ModelWord, SuggestedWord, SuggestRequest, SuggestResponse
from .suggester import Suggester, build_prompt
from .tracing import request_only
from .translation_check import TranslationJudge, check_translations


def clamp_level(level: int) -> int:
    return min(3, max(1, level))


@traceable(name="suggest", process_inputs=request_only)
async def run_suggest(
    request: SuggestRequest, catalog: Catalog, suggester: Suggester, judge: TranslationJudge | None = None
) -> SuggestResponse:
    """One traced request: build the prompt, ask the model, match its candidates against the catalog,
    then check the translations of the words the catalog does not have."""
    prompt = build_prompt(
        request.text,
        catalog.language_name(request.target),
        catalog.language_name(request.helper),
        request.level,
        request.count,
        request.locale,
    )
    try:
        candidates = (await suggester.answer(prompt)).words
    except Exception as error:
        raise ModelUnavailable(suggester.model_name, error) from error

    words = match_catalog(candidates, catalog, request.target, request.helper)
    words = (await check_translations(words, request.target, request.helper, catalog, judge))[: request.count]
    from_catalog = sum(1 for w in words if w.verified)
    return SuggestResponse(
        words=words,
        from_catalog=from_catalog,
        generated=len(words) - from_catalog,
        model=suggester.model_name,
    )


def _without_catalog(inputs: dict) -> dict:
    return {k: v for k, v in inputs.items() if k != "catalog"}


def _group(candidate: ModelWord) -> str | None:
    """The chat's words come in situations; /suggest's do not."""
    return candidate.group.strip() if isinstance(candidate, ModelChatWord) else None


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
                group=_group(candidate),
            )
        else:
            key = f"{target}:{candidate.word.casefold()}"
            word = SuggestedWord(
                word=candidate.word,
                translation=candidate.translation,
                level=clamp_level(candidate.level),
                reason=candidate.reason,
                verified=False,
                group=_group(candidate),
            )
        if key in seen:
            continue
        seen.add(key)
        words.append(word)
    return words
