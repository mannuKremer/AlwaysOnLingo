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
from dataclasses import dataclass
from typing import Protocol

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph.state import CompiledStateGraph
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from .chat import ChatContext, TurnResult, build_chat_graph, load_conversation, run_turn
from .errors import ConversationNotFound
from .models import ConversationMessage, ConversationResponse

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Conversation:
    id: str
    owner: str  # 'user:<uuid>', the caller id of access.py
    target: str
    helper: str


class ConversationStore(Protocol):
    async def create(self, owner: str, target: str, helper: str) -> Conversation: ...

    async def get(self, conversation_id: str) -> Conversation | None: ...

    async def touch(self, conversation_id: str) -> None: ...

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
                "returning id::text, owner, target, helper",
                (owner, target, helper),
            )
            return Conversation(**await cursor.fetchone())

    async def get(self, conversation_id: str) -> Conversation | None:
        # Not a uuid: it cannot exist, and Postgres would reject it with an error instead of no row.
        if not _is_uuid(conversation_id):
            return None
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                "select id::text, owner, target, helper from chat.conversations where id = %s",
                (conversation_id,),
            )
            row = await cursor.fetchone()
            return Conversation(**row) if row else None

    async def touch(self, conversation_id: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute(
                "update chat.conversations set updated_at = now() where id = %s", (conversation_id,)
            )

    async def delete(self, conversation_id: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute("delete from chat.conversations where id = %s", (conversation_id,))


class InMemoryConversationStore:
    def __init__(self) -> None:
        self._rows: dict[str, Conversation] = {}

    async def create(self, owner: str, target: str, helper: str) -> Conversation:
        conversation = Conversation(str(uuid.uuid4()), owner, target, helper)
        self._rows[conversation.id] = conversation
        return conversation

    async def get(self, conversation_id: str) -> Conversation | None:
        return self._rows.get(conversation_id)

    async def touch(self, conversation_id: str) -> None:
        pass

    async def delete(self, conversation_id: str) -> None:
        self._rows.pop(conversation_id, None)


@dataclass(frozen=True)
class ChatStorage:
    """Everything the chat keeps, opened once when the service starts and closed when it stops."""

    graph: CompiledStateGraph
    conversations: ConversationStore
    close: Callable[[], Awaitable[None]]


async def _nothing_to_close() -> None:
    pass


async def open_chat_storage(database_url: str) -> ChatStorage:
    if not database_url:
        log.warning("CHAT_DATABASE_URL is not set: conversations are kept in memory only")
        return ChatStorage(build_chat_graph(InMemorySaver()), InMemoryConversationStore(), _nothing_to_close)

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
    return ChatStorage(build_chat_graph(saver), PostgresConversationStore(pool), pool.close)


# --- The three things the web chat does, without HTTP: the route checks the caller and the quota ---


async def owned_conversation(storage: ChatStorage, conversation_id: str, owner: str) -> Conversation:
    """The conversation, only when it belongs to this caller; otherwise ConversationNotFound."""
    conversation = await storage.conversations.get(conversation_id)
    if conversation is None or conversation.owner != owner:
        raise ConversationNotFound(conversation_id)
    return conversation


async def start_conversation(
    storage: ChatStorage, owner: str, text: str, context: ChatContext
) -> tuple[Conversation, TurnResult]:
    """A new conversation with its first turn. When the turn fails, nothing of it is left behind."""
    conversation = await storage.conversations.create(owner, context.target, context.helper)
    try:
        return conversation, await run_turn(storage.graph, conversation.id, text, context)
    except Exception:
        await storage.graph.checkpointer.adelete_thread(conversation.id)
        await storage.conversations.delete(conversation.id)
        raise


async def continue_conversation(
    storage: ChatStorage, conversation: Conversation, text: str, context: ChatContext
) -> TurnResult:
    result = await run_turn(storage.graph, conversation.id, text, context)
    await storage.conversations.touch(conversation.id)
    return result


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
        )
        for m in state.get("messages", [])
    ]
    return ConversationResponse(
        id=conversation.id,
        target=conversation.target,
        helper=conversation.helper,
        messages=messages,
        words=state.get("words", []),
        known=state.get("known", []),
    )
