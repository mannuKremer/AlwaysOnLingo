"""The web chat: a conversation that refines one list of words, kept between turns and visits."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from ..access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from ..catalog import Catalog
from ..chat import ChatContext, ChatModel
from ..config import Settings, get_settings
from ..conversations import (
    ChatStorage,
    continue_conversation,
    owned_conversation,
    read_conversation,
    start_conversation,
)
from ..deps import get_catalog, get_chat, get_chat_model, get_researcher
from ..models import (
    ChatMessageRequest,
    ChatTurnResponse,
    ConversationResponse,
    StartConversationRequest,
)
from ..research import AllowSearch, Researcher

router = APIRouter(prefix="/conversations", tags=["chat"])

# Every dependency in one place; the caller comes first, so a stranger is refused before anything runs.
CallerDep = Annotated[Caller, Depends(get_caller)]
StoreDep = Annotated[AccessStore | None, Depends(get_access_store)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
CatalogDep = Annotated[Catalog, Depends(get_catalog)]
ModelDep = Annotated[ChatModel, Depends(get_chat_model)]
ChatDep = Annotated[ChatStorage, Depends(get_chat)]
ResearcherDep = Annotated[Researcher | None, Depends(get_researcher)]


def signed_in(caller: Caller) -> None:
    # A conversation belongs to one person. The iPhone's shared key is every phone at once.
    if not caller.id.startswith("user:"):
        raise HTTPException(403, "The chat needs a signed in user")


def search_quota(caller: Caller, store: AccessStore | None, settings: Settings) -> AllowSearch:
    """Each web search counts one request in the daily quota, like a message. Not refunded: the search
    was made. A used up quota (or the usage store down) only stops the searching, never the turn."""

    async def allow_search() -> bool:
        try:
            await charge_quota(caller, store, settings.system_daily_limit)
        except HTTPException:
            return False
        return True

    return allow_search


def context(
    target: str,
    helper: str,
    request: ChatMessageRequest,
    catalog: Catalog,
    model: ChatModel,
    researcher: Researcher | None,
    allow_search: AllowSearch,
) -> ChatContext:
    return ChatContext(
        target, helper, request.level, request.locale, catalog, model, researcher, allow_search
    )


def response(conversation_id: str, result, model: ChatModel) -> ChatTurnResponse:
    return ChatTurnResponse(
        conversation_id=conversation_id,
        message=result.message,
        words=result.words,
        added=result.added,
        removed=result.removed,
        model=model.model_name,
    )


@router.post("", response_model=ChatTurnResponse)
async def start(
    request: StartConversationRequest,
    caller: CallerDep,
    store: StoreDep,
    settings: SettingsDep,
    catalog: CatalogDep,
    model: ModelDep,
    chat: ChatDep,
    researcher: ResearcherDep,
) -> ChatTurnResponse:
    """Starts a conversation with its first message. Its languages are fixed from now on."""
    signed_in(caller)
    for code in (request.target, request.helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if request.target == request.helper:
        raise HTTPException(422, "target and helper must differ")
    await charge_quota(caller, store, settings.system_daily_limit)
    try:
        conversation, result = await start_conversation(
            chat,
            caller.id,
            request.text,
            context(
                request.target,
                request.helper,
                request,
                catalog,
                model,
                researcher,
                search_quota(caller, store, settings),
            ),
        )
    except Exception:
        await refund_quota(caller, store)
        raise
    return response(conversation.id, result, model)


@router.post("/{conversation_id}/messages", response_model=ChatTurnResponse)
async def send(
    conversation_id: str,
    request: ChatMessageRequest,
    caller: CallerDep,
    store: StoreDep,
    settings: SettingsDep,
    catalog: CatalogDep,
    model: ModelDep,
    chat: ChatDep,
    researcher: ResearcherDep,
) -> ChatTurnResponse:
    """One more message in the caller's conversation. 404 when it is not theirs."""
    signed_in(caller)
    conversation = await owned_conversation(chat, conversation_id, caller.id)
    await charge_quota(caller, store, settings.system_daily_limit)
    try:
        result = await continue_conversation(
            chat,
            conversation,
            request.text,
            context(
                conversation.target,
                conversation.helper,
                request,
                catalog,
                model,
                researcher,
                search_quota(caller, store, settings),
            ),
        )
    except Exception:
        await refund_quota(caller, store)
        raise
    return response(conversation.id, result, model)


@router.get("/{conversation_id}", response_model=ConversationResponse)
async def read(conversation_id: str, caller: CallerDep, chat: ChatDep) -> ConversationResponse:
    """The whole conversation, to draw it again after a reload. Not counted: no model is asked."""
    signed_in(caller)
    return await read_conversation(chat, await owned_conversation(chat, conversation_id, caller.id))
