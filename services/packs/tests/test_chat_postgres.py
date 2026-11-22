"""The chat against a real Postgres: the local Supabase from `supabase db start`, as the role packs_chat.

Skipped unless CHAT_TEST_DATABASE_URL is set, so CI (which has no database for this service) skips it:
  CHAT_TEST_DATABASE_URL=postgresql://packs_chat:local-chat-password@127.0.0.1:54322/postgres uv run pytest
"""

import os

import pytest
from test_chat import BOSS, OFFICE, FakeChatModel, answer
from test_suggest import CATALOG

from packs.chat import ChatContext, load_conversation, run_turn
from packs.conversations import open_chat_storage

DATABASE_URL = os.environ.get("CHAT_TEST_DATABASE_URL", "")

pytestmark = [
    pytest.mark.anyio,
    pytest.mark.skipif(not DATABASE_URL, reason="CHAT_TEST_DATABASE_URL is not set"),
]


def context(model: FakeChatModel) -> ChatContext:
    return ChatContext(target="ru", helper="he", level=None, locale="en", catalog=CATALOG, model=model)


async def test_a_conversation_survives_a_restart():
    first = await open_chat_storage(DATABASE_URL)
    conversation = await first.conversations.create("user:test", "ru", "he")
    try:
        await run_turn(
            first.graph, conversation.id, "a new job", context(FakeChatModel(answer(add=[OFFICE])))
        )
        await first.close()  # the service stops: nothing stays in memory

        second = await open_chat_storage(DATABASE_URL)
        result = await run_turn(
            second.graph, conversation.id, "more", context(FakeChatModel(answer(add=[BOSS])))
        )
        assert [w.word for w in result.words] == ["офис", "начальник"]
        assert result.words[0].verified  # a Pydantic model comes back from the database as itself
        state = await load_conversation(second.graph, conversation.id)
        assert [m.content for m in state["messages"]] == ["a new job", "ok", "more", "ok"]
    finally:
        await second.graph.checkpointer.adelete_thread(conversation.id)
        await second.conversations.delete(conversation.id)
        await second.close()


async def test_the_conversations_table():
    storage = await open_chat_storage(DATABASE_URL)
    try:
        created = await storage.conversations.create("user:test", "it", "he")
        assert await storage.conversations.get(created.id) == created
        await storage.conversations.touch(created.id)
        await storage.conversations.delete(created.id)
        assert await storage.conversations.get(created.id) is None
        # Not a uuid at all: simply not found, not a database error.
        assert await storage.conversations.get("not-a-uuid") is None
    finally:
        await storage.close()
