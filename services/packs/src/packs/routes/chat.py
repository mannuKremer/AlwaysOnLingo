"""The web chat: a conversation that refines one list of words, kept between turns and visits."""

import asyncio
import logging
import uuid
from collections.abc import Awaitable
from typing import Annotated

from ag_ui.core import RunAgentInput
from ag_ui.encoder import EventEncoder
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import StreamingResponse

from ..access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from ..catalog import Catalog
from ..chat import ChatContext, ChatModel, TurnResult
from ..chat_events import chat_request, run_failed, run_started, turn_events
from ..config import Settings, get_settings
from ..conversations import (
    ChatStorage,
    Conversation,
    continue_conversation,
    delete_conversation,
    list_conversations,
    owned_conversation,
    read_conversation,
    rename_conversation,
    start_conversation,
    summary,
)
from ..deps import get_catalog, get_chat, get_chat_model, get_researcher
from ..models import (
    ChatMessageRequest,
    ChatRunState,
    ChatTurnResponse,
    ConversationResponse,
    ConversationSummary,
    RenameConversationRequest,
    StartConversationRequest,
)
from ..research import AllowSearch, Researcher

router = APIRouter(prefix="/conversations", tags=["chat"])
logger = logging.getLogger(__name__)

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


def run_state(conversation: Conversation, result: TurnResult, model: ChatModel) -> ChatRunState:
    return ChatRunState(
        conversation_id=conversation.id,
        title=conversation.title,
        words=result.words,
        added=result.added,
        removed=result.removed,
        model=model.model_name,
    )


def response(conversation: Conversation, result: TurnResult, model: ChatModel) -> ChatTurnResponse:
    return ChatTurnResponse(**run_state(conversation, result, model).model_dump(), message=result.message)


def check_languages(request: StartConversationRequest, catalog: Catalog) -> None:
    for code in (request.target, request.helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if request.target == request.helper:
        raise HTTPException(422, "target and helper must differ")


def run_request[T: ChatMessageRequest](run: RunAgentInput, request_model: type[T]) -> T:
    try:
        return chat_request(run, request_model)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


async def counted[T](turn: Awaitable[T], caller: Caller, store: AccessStore | None) -> T:
    """The turn, with its request given back to the quota when it fails."""
    try:
        return await turn
    except Exception:
        await refund_quota(caller, store)
        raise


def stream_turn(
    run: RunAgentInput, turn: Awaitable[tuple[Conversation, TurnResult]], model: ChatModel
) -> StreamingResponse:
    """A turn as an AG-UI event stream. Everything that can be refused (sign in, the conversation,
    the languages, the quota) was checked before this, as plain HTTP errors; from here on a failure
    is a RUN_ERROR event, because the 200 and the first event are already sent."""
    encoder = EventEncoder()
    # The turn runs as a task of its own: a closed tab stops the stream but not the turn, so the
    # conversation is still saved and the quota stays right. The answer is there after a reload.
    task = asyncio.ensure_future(turn)

    async def frames():
        yield encoder.encode(run_started(run))
        try:
            conversation, result = await asyncio.shield(task)
        except Exception as error:
            logger.warning("Streamed chat turn failed: %s", error)
            yield encoder.encode(run_failed(error))
            return
        state = run_state(conversation, result, model)
        for event in turn_events(run, str(uuid.uuid4()), result.message, state):
            yield encoder.encode(event)

    return StreamingResponse(frames(), media_type=encoder.get_content_type())


# The OpenAPI entry of a streamed turn: AG-UI events, whose STATE_SNAPSHOT is a ChatRunState.
STREAMED = {200: {"model": ChatRunState, "content": {"text/event-stream": {}}}}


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
    check_languages(request, catalog)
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
    return response(conversation, result, model)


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
        conversation, result = await continue_conversation(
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
    return response(conversation, result, model)


@router.post("/runs", responses=STREAMED, response_class=StreamingResponse)
async def start_run(
    run: RunAgentInput,
    caller: CallerDep,
    store: StoreDep,
    settings: SettingsDep,
    catalog: CatalogDep,
    model: ModelDep,
    chat: ChatDep,
    researcher: ResearcherDep,
) -> StreamingResponse:
    """POST /conversations as an AG-UI run. The first message is the run's last user message; target,
    helper, level and locale come in forwardedProps."""
    signed_in(caller)
    request = run_request(run, StartConversationRequest)
    check_languages(request, catalog)
    await charge_quota(caller, store, settings.system_daily_limit)
    turn = start_conversation(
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
    return stream_turn(run, counted(turn, caller, store), model)


@router.post("/{conversation_id}/runs", responses=STREAMED, response_class=StreamingResponse)
async def send_run(
    conversation_id: str,
    run: RunAgentInput,
    caller: CallerDep,
    store: StoreDep,
    settings: SettingsDep,
    catalog: CatalogDep,
    model: ModelDep,
    chat: ChatDep,
    researcher: ResearcherDep,
) -> StreamingResponse:
    """POST /conversations/{id}/messages as an AG-UI run; level and locale come in forwardedProps."""
    signed_in(caller)
    request = run_request(run, ChatMessageRequest)
    conversation = await owned_conversation(chat, conversation_id, caller.id)
    await charge_quota(caller, store, settings.system_daily_limit)
    turn = continue_conversation(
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
    return stream_turn(run, counted(turn, caller, store), model)


@router.get("", response_model=list[ConversationSummary])
async def list_mine(caller: CallerDep, chat: ChatDep) -> list[ConversationSummary]:
    """The caller's conversations, the last one used first, at most 100. Not counted."""
    signed_in(caller)
    return await list_conversations(chat, caller.id)


@router.get("/{conversation_id}", response_model=ConversationResponse)
async def read(conversation_id: str, caller: CallerDep, chat: ChatDep) -> ConversationResponse:
    """The whole conversation, to draw it again after a reload. Not counted: no model is asked."""
    signed_in(caller)
    return await read_conversation(chat, await owned_conversation(chat, conversation_id, caller.id))


@router.patch("/{conversation_id}", response_model=ConversationSummary)
async def rename(
    conversation_id: str, request: RenameConversationRequest, caller: CallerDep, chat: ChatDep
) -> ConversationSummary:
    """Renames the caller's conversation. The model never renames it afterwards. Not counted."""
    signed_in(caller)
    conversation = await owned_conversation(chat, conversation_id, caller.id)
    return summary(await rename_conversation(chat, conversation, request.title))


@router.delete("/{conversation_id}", status_code=204)
async def delete(conversation_id: str, caller: CallerDep, chat: ChatDep) -> Response:
    """Deletes the caller's conversation for good: its row and everything LangGraph saved for it."""
    signed_in(caller)
    await delete_conversation(chat, await owned_conversation(chat, conversation_id, caller.id))
    return Response(status_code=204)
