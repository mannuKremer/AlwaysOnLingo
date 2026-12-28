"""Where conversations live: who owns each one, and the checkpointer that keeps their state.

With CHAT_DATABASE_URL set, both are in Postgres, in the schema `chat` (migration 20261121120000_chat),
reached as the role packs_chat, which may use that schema and nothing else. Without it (tests, or a quick
local run without Docker), both are kept in memory and forgotten when the process stops.

No HTTP here: a conversation that is not the caller's raises ConversationNotFound, which main.py turns
into a 404.
"""

import logging
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from typing import Protocol

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph.state import CompiledStateGraph
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from .chat import ChatContext, OnProgress, TurnResult, build_chat_graph, load_conversation, run_turn
from .errors import ConversationNotFound
from .list_store import InMemoryListStore, ListStore, PostgresListStore
from .memory import Recalled, recall, remember
from .memory_store import InMemoryMemoryStore, MemoryStore, PostgresMemoryStore
from .models import (
    ConversationMessage,
    ConversationResponse,
    ConversationSummary,
    SavedListStatus,
    SuggestedWord,
)

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Conversation:
    id: str
    owner: str  # 'user:<uuid>', the caller id of access.py
    target: str
    helper: str
    title: str | None = None  # None until the model names it; a rename by the user replaces it
    updated_at: datetime | None = None


# The list of conversations shows at most this many, newest first.
LIST_LIMIT = 100

_COLUMNS = "id::text, owner, target, helper, title, updated_at"


class ConversationStore(Protocol):
    async def create(self, owner: str, target: str, helper: str) -> Conversation: ...

    async def get(self, conversation_id: str) -> Conversation | None: ...

    async def list(self, owner: str) -> list[Conversation]: ...

    async def touch(self, conversation_id: str) -> None: ...

    async def set_title(self, conversation_id: str, title: str, *, only_if_empty: bool = False) -> None: ...

    async def delete(self, conversation_id: str) -> None: ...


def _is_uuid(value: str) -> bool:
    try:
        uuid.UUID(value)
    except ValueError:
        return False
    return True


class PostgresConversationStore:
    """The table chat.conversations. Every query names its columns, so the code reads like the table."""

    def __init__(self, pool: AsyncConnectionPool):
        self._pool = pool

    async def create(self, owner: str, target: str, helper: str) -> Conversation:
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                "insert into chat.conversations (owner, target, helper) values (%s, %s, %s) "
                f"returning {_COLUMNS}",
                (owner, target, helper),
            )
            return Conversation(**await cursor.fetchone())

    async def get(self, conversation_id: str) -> Conversation | None:
        # Not a uuid: it cannot exist, and Postgres would reject it with an error instead of no row.
        if not _is_uuid(conversation_id):
            return None
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                f"select {_COLUMNS} from chat.conversations where id = %s",
                (conversation_id,),
            )
            row = await cursor.fetchone()
            return Conversation(**row) if row else None

    async def list(self, owner: str) -> list[Conversation]:
        # The index (owner, updated_at desc) answers this without sorting.
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                f"select {_COLUMNS} from chat.conversations where owner = %s "
                "order by updated_at desc limit %s",
                (owner, LIST_LIMIT),
            )
            return [Conversation(**row) for row in await cursor.fetchall()]

    async def touch(self, conversation_id: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute(
                "update chat.conversations set updated_at = now() where id = %s", (conversation_id,)
            )

    async def set_title(self, conversation_id: str, title: str, *, only_if_empty: bool = False) -> None:
        # only_if_empty is checked by the database in the same statement, so a rename made while a turn
        # was running is never overwritten by the model's title.
        condition = " and title is null" if only_if_empty else ""
        async with self._pool.connection() as conn:
            await conn.execute(
                f"update chat.conversations set title = %s where id = %s{condition}",
                (title, conversation_id),
            )

    async def delete(self, conversation_id: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute("delete from chat.conversations where id = %s", (conversation_id,))


class InMemoryConversationStore:
    def __init__(self) -> None:
        self._rows: dict[str, Conversation] = {}
        self._last = datetime.min.replace(tzinfo=UTC)

    def _now(self) -> datetime:
        # Always later than the last one, so two turns in the same microsecond still have an order.
        self._last = max(datetime.now(UTC), self._last + timedelta(microseconds=1))
        return self._last

    async def create(self, owner: str, target: str, helper: str) -> Conversation:
        conversation = Conversation(str(uuid.uuid4()), owner, target, helper, None, self._now())
        self._rows[conversation.id] = conversation
        return conversation

    async def get(self, conversation_id: str) -> Conversation | None:
        return self._rows.get(conversation_id)

    async def list(self, owner: str) -> list[Conversation]:
        mine = [c for c in self._rows.values() if c.owner == owner]
        return sorted(mine, key=lambda c: c.updated_at, reverse=True)[:LIST_LIMIT]

    async def touch(self, conversation_id: str) -> None:
        if conversation := self._rows.get(conversation_id):
            self._rows[conversation_id] = replace(conversation, updated_at=self._now())

    async def set_title(self, conversation_id: str, title: str, *, only_if_empty: bool = False) -> None:
        conversation = self._rows.get(conversation_id)
        if conversation and not (only_if_empty and conversation.title):
            self._rows[conversation_id] = replace(conversation, title=title)

    async def delete(self, conversation_id: str) -> None:
        self._rows.pop(conversation_id, None)


@dataclass(frozen=True)
class ChatStorage:
    """Everything the chat keeps, opened once when the service starts and closed when it stops."""

    graph: CompiledStateGraph
    conversations: ConversationStore
    close: Callable[[], Awaitable[None]]
    # The lists saved from conversations, in the same database (their own schema, the same pool).
    lists: ListStore = field(default_factory=InMemoryListStore)
    # Long term memory, in the same database too. It is always here, so that a user can see and delete
    # what is remembered; memory_available (MEMORY_ENABLED) says whether the chat uses it.
    memory: MemoryStore = field(default_factory=InMemoryMemoryStore)
    memory_available: bool = False

    @property
    def chat_memory(self) -> MemoryStore | None:
        """The memory a turn reads and adds to, or None while it is off for everybody."""
        return self.memory if self.memory_available else None


async def _nothing_to_close() -> None:
    pass


async def open_chat_storage(database_url: str, *, memory_enabled: bool = False) -> ChatStorage:
    if not database_url:
        log.warning("CHAT_DATABASE_URL is not set: conversations are kept in memory only")
        return ChatStorage(
            build_chat_graph(InMemorySaver()),
            InMemoryConversationStore(),
            _nothing_to_close,
            memory_available=memory_enabled,
        )

    # A few connections opened once and reused (like `new Pool()` of pg in Node). Small, because the
    # free Supabase plan limits connections. The settings are what the checkpointer needs: autocommit
    # (each statement stands alone), rows as dicts, and no prepared statements (safe behind a pooler).
    pool = AsyncConnectionPool(
        database_url,
        min_size=1,
        max_size=3,
        open=False,
        kwargs={"autocommit": True, "prepare_threshold": None, "row_factory": dict_row},
    )
    await pool.open(wait=True, timeout=10)
    saver = AsyncPostgresSaver(pool)
    # Creates LangGraph's own tables the first time (in `chat`, the role's search_path); afterwards it
    # finds them in checkpoint_migrations and does nothing.
    await saver.setup()
    return ChatStorage(
        build_chat_graph(saver),
        PostgresConversationStore(pool),
        pool.close,
        PostgresListStore(pool),
        PostgresMemoryStore(pool),
        memory_available=memory_enabled,
    )


# --- The three things the web chat does, without HTTP: the route checks the caller and the quota ---


async def owned_conversation(storage: ChatStorage, conversation_id: str, owner: str) -> Conversation:
    """The conversation, only when it belongs to this caller; otherwise ConversationNotFound."""
    conversation = await storage.conversations.get(conversation_id)
    if conversation is None or conversation.owner != owner:
        raise ConversationNotFound(conversation_id)
    return conversation


async def _forget(storage: ChatStorage, conversation_id: str) -> None:
    """Both halves of a conversation: LangGraph's checkpoints (its state) and our row (its owner)."""
    await storage.graph.checkpointer.adelete_thread(conversation_id)
    # A list saved from it stays (it is a copy); only its link to the conversation goes.
    await storage.lists.detach_conversation(conversation_id)
    await storage.conversations.delete(conversation_id)


def _with_memory(context: ChatContext, recalled: Recalled | None) -> ChatContext:
    return replace(context, remembered_words=recalled.known_words) if recalled else context


async def _after_turn(
    storage: ChatStorage, conversation: Conversation, result: TurnResult, recalled: Recalled | None
) -> tuple[Conversation, TurnResult]:
    """Moves the conversation to the top of the list, keeps the model's title, if it has none yet, and
    saves in long term memory what the message said the user knows. Only a turn that succeeded gets here."""
    await storage.conversations.touch(conversation.id)
    if result.title and conversation.title is None:
        await storage.conversations.set_title(conversation.id, result.title, only_if_empty=True)
    if recalled:  # None: this turn has no memory, so nothing is saved either
        remembered = await remember(
            storage.chat_memory, conversation.owner, conversation.target, result.known, result.not_known
        )
        result = replace(result, remembered=remembered)
    return await storage.conversations.get(conversation.id) or conversation, result


async def start_conversation(
    storage: ChatStorage, owner: str, text: str, context: ChatContext, on_progress: OnProgress | None = None
) -> tuple[Conversation, TurnResult]:
    """A new conversation with its first turn. When the turn fails, nothing of it is left behind."""
    recalled = await recall(storage.chat_memory, owner, context.target)
    context = _with_memory(context, recalled)
    conversation = await storage.conversations.create(owner, context.target, context.helper)
    try:
        result = await run_turn(
            storage.graph, conversation.id, text, replace(context, needs_title=True), on_progress
        )
    except BaseException:  # also CancelledError: a stopped first turn leaves no conversation
        await _forget(storage, conversation.id)
        raise
    return await _after_turn(storage, conversation, result, recalled)


async def continue_conversation(
    storage: ChatStorage,
    conversation: Conversation,
    text: str,
    context: ChatContext,
    on_progress: OnProgress | None = None,
) -> tuple[Conversation, TurnResult]:
    """One more turn. The model is asked for a title only while the conversation has none."""
    recalled = await recall(storage.chat_memory, conversation.owner, conversation.target)
    context = replace(_with_memory(context, recalled), needs_title=conversation.title is None)
    result = await run_turn(storage.graph, conversation.id, text, context, on_progress)
    return await _after_turn(storage, conversation, result, recalled)


async def list_conversations(storage: ChatStorage, owner: str) -> list[ConversationSummary]:
    """The caller's conversations, the last one used first."""
    return [summary(c) for c in await storage.conversations.list(owner)]


async def rename_conversation(storage: ChatStorage, conversation: Conversation, title: str) -> Conversation:
    """The user's title. It replaces the model's, and the model never names this conversation again."""
    await storage.conversations.set_title(conversation.id, title)
    return replace(conversation, title=title)


async def delete_conversation(storage: ChatStorage, conversation: Conversation) -> None:
    await _forget(storage, conversation.id)


def summary(conversation: Conversation) -> ConversationSummary:
    return ConversationSummary(
        id=conversation.id,
        title=conversation.title,
        target=conversation.target,
        helper=conversation.helper,
        updated_at=conversation.updated_at,
    )


async def read_conversation(storage: ChatStorage, conversation: Conversation) -> ConversationResponse:
    """The conversation as the web app draws it after a reload."""
    state = await load_conversation(storage.graph, conversation.id) or {}
    messages = [
        ConversationMessage(role="user", text=m.content)
        if isinstance(m, HumanMessage)
        else ConversationMessage(
            role="assistant",
            text=m.content,
            added=m.additional_kwargs.get("added", []),
            removed=m.additional_kwargs.get("removed", []),
            already_known=m.additional_kwargs.get("already_known", []),
            comparisons=m.additional_kwargs.get("comparisons", []),
        )
        for m in state.get("messages", [])
    ]
    words = state.get("words", [])
    return ConversationResponse(
        id=conversation.id,
        title=conversation.title,
        target=conversation.target,
        helper=conversation.helper,
        messages=messages,
        words=words,
        known=state.get("known", []),
        saved_list=await saved_list(storage, conversation.id, words),
    )


def _same_words(a: list[SuggestedWord], b: list[SuggestedWord]) -> bool:
    """The same words with the same translations, in the same order: what the Lock Screen would show."""
    return [(w.word, w.translation) for w in a] == [(w.word, w.translation) for w in b]


async def saved_list(
    storage: ChatStorage, conversation_id: str, words: list[SuggestedWord]
) -> SavedListStatus | None:
    """The list saved from this conversation, and whether it still holds the conversation's list."""
    saved = await storage.lists.for_conversation(conversation_id)
    if saved is None:
        return None
    return SavedListStatus(id=saved.id, up_to_date=_same_words(await storage.lists.words(saved.id), words))
