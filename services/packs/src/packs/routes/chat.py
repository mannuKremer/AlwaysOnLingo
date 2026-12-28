"""The web chat: a conversation that refines one list of words, kept between turns and visits."""

import asyncio
import logging
import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated

from ag_ui.core import BaseEvent, EventType, RunAgentInput
from ag_ui.encoder import EventEncoder
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import StreamingResponse

from ..access import AccessStore, Caller, charge_quota, get_access_store, get_caller, refund_quota
from ..catalog import Catalog
from ..chat import ChatContext, ChatModel, OnProgress, TurnResult
from ..chat_events import (
    heartbeat,
    progress_event,
    run_failed,
    run_started,
    run_stopped,
    run_text,
    turn_events,
)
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
from ..deps import get_catalog, get_chat, get_chat_model, get_researcher, get_translation_judge
from ..models import (
    ChatRunInput,
    ChatRunState,
    ChatSettings,
    ConversationResponse,
    ConversationSummary,
    RenameConversationRequest,
    StartChatRunInput,
    StartChatSettings,
)
from ..research import AllowSearch, Researcher
from ..translation_check import TranslationJudge

router = APIRouter(prefix="/conversations", tags=["chat"])
logger = logging.getLogger(__name__)

# A quiet turn sends a heartbeat this often. Well below the web app's 60 seconds without an event.
HEARTBEAT_SECONDS = 15

# Every dependency in one place; the caller comes first, so a stranger is refused before anything runs.
CallerDep = Annotated[Caller, Depends(get_caller)]
StoreDep = Annotated[AccessStore | None, Depends(get_access_store)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
CatalogDep = Annotated[Catalog, Depends(get_catalog)]
ModelDep = Annotated[ChatModel, Depends(get_chat_model)]
ChatDep = Annotated[ChatStorage, Depends(get_chat)]
ResearcherDep = Annotated[Researcher | None, Depends(get_researcher)]
JudgeDep = Annotated[TranslationJudge, Depends(get_translation_judge)]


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
    turn: ChatSettings,
    catalog: Catalog,
    model: ChatModel,
    researcher: Researcher | None,
    allow_search: AllowSearch,
    settings: Settings,
    judge: TranslationJudge,
) -> ChatContext:
    return ChatContext(
        target,
        helper,
        turn.level,
        turn.locale,
        catalog,
        model,
        researcher,
        allow_search,
        time_limit=settings.turn_timeout_seconds,
        judge=judge,
    )


def run_state(conversation: Conversation, result: TurnResult, model: ChatModel) -> ChatRunState:
    return ChatRunState(
        conversation_id=conversation.id,
        title=conversation.title,
        words=result.words,
        added=result.added,
        removed=result.removed,
        already_known=result.already_known,
        remembered=result.remembered,
        model=model.model_name,
    )


def check_languages(request: StartChatSettings, catalog: Catalog) -> None:
    for code in (request.target, request.helper):
        if code not in catalog.languages:
            raise HTTPException(422, f"Unknown language: {code}")
    if request.target == request.helper:
        raise HTTPException(422, "target and helper must differ")


def message_text(run: RunAgentInput) -> str:
    try:
        return run_text(run)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


async def counted[T](turn: Awaitable[T], caller: Caller, store: AccessStore | None) -> T:
    """The turn, with its request given back to the quota when it fails or is stopped."""
    try:
        return await turn
    except BaseException:  # also CancelledError: the user pressed Stop
        await refund_quota(caller, store)
        raise


# Turns that are still running. asyncio keeps only a weak reference to a task, so a task nobody holds
# may be collected before it finishes; this set holds each one until it is done.
_running_turns: set[asyncio.Task] = set()
# Conversations with a turn still running. A page that gave up on a turn (Stop, a lost connection) may
# send again while the first turn goes on; two turns at once would both be saved, the message twice.
# Kept in this process only. Cloud Run may run two instances (packs.yml, --max-instances=2), so a second
# turn that lands on the other one is not caught; a row lock in the database would be, when needed.
_busy_conversations: set[str] = set()
# The turns that Stop can reach: run id (from the page, AG-UI's runId) to its owner and task.
_stoppable_turns: dict[str, tuple[str, asyncio.Task]] = {}


def one_turn_at_a_time(conversation_id: str) -> None:
    if conversation_id in _busy_conversations:
        raise HTTPException(409, "The previous message of this conversation is still being answered")


def stream_turn(
    run: RunAgentInput,
    turn: Callable[[OnProgress], Awaitable[tuple[Conversation, TurnResult]]],
    model: ChatModel,
    owner: str,
    conversation_id: str | None = None,
) -> StreamingResponse:
    """A turn as an AG-UI event stream. Everything that can be refused (sign in, the conversation,
    the languages, the quota) was checked before this, as plain HTTP errors; from here on a failure
    is a RUN_ERROR event, because the 200 and the first event are already sent.

    The turn and the stream meet at a queue, like a Go channel: the turn puts events in as they
    happen, the stream takes them out and sends them. The turn runs as a task of its own, so a
    closed tab stops the stream but not the turn: the conversation is still saved and the quota
    stays right, and the answer is there after a reload.

    The turn has a budget (ChatContext.time_limit) and ends with RUN_ERROR "timeout" past it. While it
    is quiet the stream sends a heartbeat, so the page does not give up first.

    Stop on the page stops the turn here too (stop_run): it ends like a failed turn, nothing saved and
    the request given back. A closed tab is not a Stop, and its turn goes on.
    """
    encoder = EventEncoder()
    events: asyncio.Queue[BaseEvent] = asyncio.Queue()

    def on_progress(progress) -> None:
        events.put_nowait(progress_event(progress))

    async def produce() -> None:
        try:
            conversation, result = await turn(on_progress)
        except asyncio.CancelledError:
            events.put_nowait(run_stopped())
            return
        except Exception as error:
            logger.warning("Streamed chat turn failed: %s", error)
            events.put_nowait(run_failed(error))
            return
        state = run_state(conversation, result, model)
        for event in turn_events(run, str(uuid.uuid4()), result.message, state, result.comparisons):
            events.put_nowait(event)

    task = asyncio.create_task(produce())
    _running_turns.add(task)
    task.add_done_callback(_running_turns.discard)
    _stoppable_turns[run.run_id] = (owner, task)
    task.add_done_callback(lambda _: _stoppable_turns.pop(run.run_id, None))
    if conversation_id:
        _busy_conversations.add(conversation_id)
        task.add_done_callback(lambda _: _busy_conversations.discard(conversation_id))

    async def frames():
        yield encoder.encode(run_started(run))
        while True:
            try:
                event = await asyncio.wait_for(events.get(), HEARTBEAT_SECONDS)
            except TimeoutError:
                yield encoder.encode(heartbeat())
                continue
            yield encoder.encode(event)
            if event.type in (EventType.RUN_FINISHED, EventType.RUN_ERROR):
                return

    return StreamingResponse(frames(), media_type=encoder.get_content_type())


# The OpenAPI entry of a streamed turn: AG-UI events, whose STATE_SNAPSHOT is a ChatRunState.
STREAMED = {200: {"model": ChatRunState, "content": {"text/event-stream": {}}}}


@router.post("/runs", responses=STREAMED, response_class=StreamingResponse)
async def start_run(
    run: StartChatRunInput,
    caller: CallerDep,
    store: StoreDep,
    settings: SettingsDep,
    catalog: CatalogDep,
    model: ModelDep,
    chat: ChatDep,
    researcher: ResearcherDep,
    judge: JudgeDep,
) -> StreamingResponse:
    """Starts a conversation with its first turn, streamed as AG-UI events. The message is the run's
    last user message; target, helper, level and locale come in forwardedProps. The languages are
    fixed from now on."""
    signed_in(caller)
    text = message_text(run)
    request = run.forwarded_props
    check_languages(request, catalog)
    await charge_quota(caller, store, settings.system_daily_limit)
    turn_context = context(
        request.target,
        request.helper,
        request,
        catalog,
        model,
        researcher,
        search_quota(caller, store, settings),
        settings,
        judge,
    )

    def turn(on_progress: OnProgress):
        return counted(start_conversation(chat, caller.id, text, turn_context, on_progress), caller, store)

    return stream_turn(run, turn, model, caller.id)


@router.delete("/runs/{run_id}", status_code=204)
async def stop_run(run_id: str, caller: CallerDep) -> Response:
    """Stops the caller's turn that is still running: Stop on the page. Nothing of it is saved and its
    request goes back to the quota. 204 also when there is no such turn (it may have just ended), so
    a Stop never fails; someone else's run is left alone."""
    signed_in(caller)
    stoppable = _stoppable_turns.get(run_id)
    if stoppable and stoppable[0] == caller.id:
        stoppable[1].cancel()
    return Response(status_code=204)


@router.post("/{conversation_id}/runs", responses=STREAMED, response_class=StreamingResponse)
async def send_run(
    conversation_id: str,
    run: ChatRunInput,
    caller: CallerDep,
    store: StoreDep,
    settings: SettingsDep,
    catalog: CatalogDep,
    model: ModelDep,
    chat: ChatDep,
    researcher: ResearcherDep,
    judge: JudgeDep,
) -> StreamingResponse:
    """One more turn in the caller's conversation, streamed as AG-UI events; level and locale come in
    forwardedProps. 404 when it is not theirs."""
    signed_in(caller)
    text = message_text(run)
    request = run.forwarded_props
    conversation = await owned_conversation(chat, conversation_id, caller.id)
    one_turn_at_a_time(conversation.id)
    await charge_quota(caller, store, settings.system_daily_limit)
    turn_context = context(
        conversation.target,
        conversation.helper,
        request,
        catalog,
        model,
        researcher,
        search_quota(caller, store, settings),
        settings,
        judge,
    )

    def turn(on_progress: OnProgress):
        return counted(
            continue_conversation(chat, conversation, text, turn_context, on_progress), caller, store
        )

    return stream_turn(run, turn, model, caller.id, conversation.id)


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
