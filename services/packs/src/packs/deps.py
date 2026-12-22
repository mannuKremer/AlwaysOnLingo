"""Dependencies the routes ask for: the catalog and the models. Each is built once and reused.

Tests replace them with app.dependency_overrides[get_catalog] = ..., which matches by function.
"""

from typing import Annotated

from fastapi import Depends, HTTPException, Request

from .catalog import Catalog, CatalogSource
from .chat import ChatModel, build_chat_model
from .config import Settings, get_settings
from .conversations import ChatStorage
from .look import LookDesigner, build_designer
from .research import Researcher, build_researcher
from .suggester import Suggester, build_suggester
from .transcribe import Transcriber, build_transcriber
from .translation_check import TranslationJudge, build_translation_judge

_catalog_source: CatalogSource | None = None
_suggester: Suggester | None = None
_designer: LookDesigner | None = None
_chat_model: ChatModel | None = None
_judge: TranslationJudge | None = None
_transcriber: Transcriber | None = None
# None is a valid answer (no research), so a separate flag says whether it was built.
_researcher: Researcher | None = None
_researcher_built = False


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
        try:
            _suggester = build_suggester(settings)
        except ValueError as error:
            raise HTTPException(503, str(error)) from error
    return _suggester


def get_designer(settings: Annotated[Settings, Depends(get_settings)]) -> LookDesigner:
    global _designer
    if _designer is None:
        try:
            _designer = build_designer(settings)
        except ValueError as error:
            raise HTTPException(503, str(error)) from error
    return _designer


def get_chat_model(settings: Annotated[Settings, Depends(get_settings)]) -> ChatModel:
    global _chat_model
    if _chat_model is None:
        try:
            _chat_model = build_chat_model(settings)
        except ValueError as error:
            raise HTTPException(503, str(error)) from error
    return _chat_model


def get_translation_judge(settings: Annotated[Settings, Depends(get_settings)]) -> TranslationJudge:
    global _judge
    if _judge is None:
        try:
            _judge = build_translation_judge(settings)
        except ValueError as error:
            raise HTTPException(503, str(error)) from error
    return _judge


def get_researcher(settings: Annotated[Settings, Depends(get_settings)]) -> Researcher | None:
    """The chat's web research, or None without TAVILY_API_KEY or OpenRouter."""
    global _researcher, _researcher_built
    if not _researcher_built:
        _researcher = build_researcher(settings)
        _researcher_built = True
    return _researcher


def get_transcriber(settings: Annotated[Settings, Depends(get_settings)]) -> Transcriber:
    global _transcriber
    if _transcriber is None:
        try:
            _transcriber = build_transcriber(settings)
        except ValueError as error:
            raise HTTPException(503, str(error)) from error
    return _transcriber


def get_chat(request: Request) -> ChatStorage:
    """The chat graph and the conversations table, opened by main.lifespan."""
    return request.app.state.chat
