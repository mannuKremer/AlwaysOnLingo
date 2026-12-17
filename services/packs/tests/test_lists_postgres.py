"""Lists against a real Postgres: the local Supabase, as the role packs_chat. What the in-memory store only
imitates is checked here for real: the upsert, the transaction, the Lock Screen's unique index and the
foreign keys. Skipped unless CHAT_TEST_DATABASE_URL is set (see test_chat_postgres.py)."""

import os

import pytest
from test_chat import BOSS, OFFICE, SALARY, FakeChatModel, answer
from test_suggest import CATALOG

from packs.chat import ChatContext, run_turn
from packs.conversations import delete_conversation, open_chat_storage
from packs.lists import save_list

DATABASE_URL = os.environ.get("CHAT_TEST_DATABASE_URL", "")

pytestmark = [
    pytest.mark.anyio,
    pytest.mark.skipif(not DATABASE_URL, reason="CHAT_TEST_DATABASE_URL is not set"),
]

OWNER = "user:packs-test"


async def conversation_with(storage, *words):
    conversation = await storage.conversations.create(OWNER, "ru", "he")
    context = ChatContext("ru", "he", None, "en", CATALOG, FakeChatModel(answer(add=list(words))))
    await run_turn(storage.graph, conversation.id, "a new job", context)
    return conversation


async def test_save_again_list_lock_screen_and_delete():
    storage = await open_chat_storage(DATABASE_URL)
    conversations = []
    try:
        first = await conversation_with(storage, OFFICE, BOSS)
        second = await conversation_with(storage, SALARY)
        conversations += [first, second]

        saved, created = await save_list(storage, first)
        assert created and saved.word_count == 2
        assert [(w.word, w.verified) for w in saved.words] == [("офис", True), ("начальник", False)]
        assert saved.preview[0].translation == "משרד"

        # Saving again is the same list, with the conversation's new list.
        context = ChatContext("ru", "he", None, "en", CATALOG, FakeChatModel(answer(remove=["начальник"])))
        await run_turn(storage.graph, first.id, "I know the boss", context)
        again, created = await save_list(storage, first)
        assert not created and again.id == saved.id
        assert [w.word for w in again.words] == ["офис"]

        other, _ = await save_list(storage, second)
        assert [p.id for p in await storage.lists.list(OWNER)] == [other.id, saved.id]

        # The Lock Screen moves from one list to the other, never two at once.
        await storage.lists.set_lock_screen(OWNER, saved.id, True)
        await storage.lists.set_lock_screen(OWNER, other.id, True)
        on = [p.id for p in await storage.lists.list(OWNER) if p.on_lock_screen]
        assert on == [other.id]

        # Deleting the conversation keeps the list (set null); deleting the list takes its words (cascade).
        await delete_conversation(storage, first)
        conversations.remove(first)
        kept = await storage.lists.get(saved.id)
        assert kept.conversation_id is None and kept.word_count == 1
        await storage.lists.delete(saved.id)
        assert await storage.lists.get(saved.id) is None
        assert await storage.lists.words(saved.id) == []
    finally:
        for saved in await storage.lists.list(OWNER):
            await storage.lists.delete(saved.id)
        for conversation in conversations:
            await delete_conversation(storage, conversation)
        await storage.close()
