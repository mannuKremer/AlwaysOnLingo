"""Long term memory: the store, and a user's words across whole conversations, with a fake model.

The store's tests run on both stores: the one in memory always, and the real tables when
CHAT_TEST_DATABASE_URL is set (see test_chat_postgres.py)."""

import asyncio
import os
import uuid
from dataclasses import replace

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from test_chat import BOSS, OFFICE, SALARY, FakeChatModel, answer, setup, words_of

from packs import memory
from packs.chat import build_chat_graph
from packs.conversations import (
    ChatStorage,
    InMemoryConversationStore,
    continue_conversation,
    delete_conversation,
    open_chat_storage,
    start_conversation,
)
from packs.errors import ModelUnavailable
from packs.memory_store import InMemoryMemoryStore, PostgresMemoryStore

DATABASE_URL = os.environ.get("CHAT_TEST_DATABASE_URL", "")

pytestmark = pytest.mark.anyio


# --- The store ---


@pytest.fixture(
    params=[
        "in memory",
        pytest.param(
            "postgres",
            marks=pytest.mark.skipif(not DATABASE_URL, reason="CHAT_TEST_DATABASE_URL is not set"),
        ),
    ]
)
async def store(request, anyio_backend):
    if request.param == "in memory":
        yield InMemoryMemoryStore()
        return
    storage = await open_chat_storage(DATABASE_URL, memory_enabled=True)
    yield storage.memory
    await storage.close()


@pytest.fixture
async def users(store):
    """Two owners nobody else uses, cleaned at the end."""
    pair = f"user:test-{uuid.uuid4()}", f"user:test-{uuid.uuid4()}"
    yield pair
    for owner in pair:
        await store.delete_everything(owner)
    if isinstance(store, PostgresMemoryStore):  # the switch stays by design, so its rows are cleaned here
        async with store._pool.connection() as conn:
            await conn.execute("delete from memory.settings where owner = any(%s)", (list(pair),))


def texts(known) -> list[str]:
    return [k.word for k in known]


async def test_a_word_is_kept_once_however_it_is_written(store, users):
    mannu, _ = users
    assert texts(await store.add_known_words(mannu, "ru", [" Кофе ", "кофе", "чай"])) == ["Кофе", "чай"]
    assert await store.add_known_words(mannu, "ru", ["КОФЕ"]) == []
    assert sorted(texts(await store.known_words(mannu, "ru"))) == ["Кофе", "чай"]


async def test_words_are_newest_first_and_each_language_has_its_own(store, users):
    mannu, _ = users
    await store.add_known_words(mannu, "ru", ["кофе"])
    await store.add_known_words(mannu, "uk", ["кофе"])
    await store.add_known_words(mannu, "ru", ["чай"])
    assert texts(await store.known_words(mannu, "ru")) == ["чай", "кофе"]
    assert [(k.target, k.word) for k in await store.known_words(mannu)] == [
        ("ru", "чай"),
        ("uk", "кофе"),
        ("ru", "кофе"),
    ]


async def test_one_user_never_reaches_another(store, users):
    mannu, dana = users
    [coffee] = await store.add_known_words(mannu, "ru", ["кофе"])
    assert await store.known_words(dana, "ru") == []
    assert await store.known_words(dana) == []
    assert await store.forget_known_words(dana, "ru", ["кофе"]) == []
    assert not await store.delete_known_word(dana, coffee.id)
    await store.delete_everything(dana)
    await store.set_enabled(dana, False)
    assert await store.is_enabled(mannu)
    assert await store.known_words(mannu, "ru") == [coffee]


async def test_forgetting_by_word_by_id_and_everything(store, users):
    mannu, _ = users
    [coffee, tea, _] = await store.add_known_words(mannu, "ru", ["кофе", "чай", "вода"])
    assert await store.forget_known_words(mannu, "ru", ["КОФЕ", "nothing"]) == [coffee]
    assert await store.delete_known_word(mannu, tea.id)
    assert not await store.delete_known_word(mannu, tea.id)
    assert not await store.delete_known_word(mannu, "not-a-uuid")
    assert texts(await store.known_words(mannu)) == ["вода"]
    await store.delete_everything(mannu)
    assert await store.known_words(mannu) == []


async def test_the_switch_is_on_until_it_is_turned_off(store, users):
    mannu, _ = users
    assert await store.is_enabled(mannu)
    await store.set_enabled(mannu, False)
    assert not await store.is_enabled(mannu)
    await store.set_enabled(mannu, True)
    assert await store.is_enabled(mannu)


# --- Across conversations ---


class Chat:
    """A service with memory, and turns written as one line each."""

    def __init__(self, store: InMemoryMemoryStore, available: bool = True):
        self.storage = ChatStorage(
            build_chat_graph(InMemorySaver()),
            InMemoryConversationStore(),
            None,
            memory=store,
            memory_available=available,
        )

    async def start(self, *answers, text="words for a new job", owner="user:mannu", target="ru"):
        _, context, _ = setup()
        context = replace(context, model=FakeChatModel(*answers), target=target)
        return await start_conversation(self.storage, owner, text, context)

    async def send(self, conversation, *answers, text):
        _, context, _ = setup()
        context = replace(context, model=FakeChatModel(*answers))
        return await continue_conversation(self.storage, conversation, text, context)


@pytest.fixture
def chat():
    return Chat(InMemoryMemoryStore())


OFFERS_OFFICE = answer(add=[OFFICE, SALARY])


async def test_a_word_known_in_one_conversation_stays_out_of_the_next(chat):
    conversation, _ = await chat.start(OFFERS_OFFICE)
    _, said = await chat.send(conversation, answer(known=["офис"]), text="I know офис")
    assert [(k.target, k.word) for k in said.remembered.known_words] == [("ru", "офис")]

    _, result = await chat.start(OFFERS_OFFICE)
    assert words_of(result) == ["зарплата"]
    assert result.remembered is None  # nothing new was said


async def test_another_user_and_another_language_are_not_affected(chat):
    await chat.start(answer(known=["офис"]), text="I know офис")
    _, dana = await chat.start(OFFERS_OFFICE, owner="user:dana")
    assert words_of(dana) == ["офис", "зарплата"]
    assert await chat.storage.memory.known_words("user:mannu", "he") == []


async def test_a_word_taken_back_is_forgotten(chat):
    await chat.start(answer(known=["офис"]), text="I know офис")
    _, result = await chat.start(answer(not_known=["офис"], add=[OFFICE]), text="I forgot офис")
    assert words_of(result) == ["офис"]
    assert result.remembered.forgotten == ["офис"]
    assert await chat.storage.memory.known_words("user:mannu") == []


async def test_a_deleted_word_does_not_come_back_with_the_next_message(chat):
    conversation, said = await chat.start(answer(known=["офис"]), text="I know офис")
    await chat.storage.memory.delete_known_word("user:mannu", said.remembered.known_words[0].id)
    # The model still sees the old message and names the word again.
    _, result = await chat.send(conversation, answer(known=["офис"], add=[BOSS]), text="more")
    assert result.remembered is None
    _, elsewhere = await chat.start(OFFERS_OFFICE)
    assert words_of(elsewhere) == ["офис", "зарплата"]


async def test_memory_outlives_its_conversation(chat):
    conversation, _ = await chat.start(answer(known=["офис"]), text="I know офис")
    await delete_conversation(chat.storage, conversation)
    _, result = await chat.start(OFFERS_OFFICE)
    assert words_of(result) == ["зарплата"]


async def test_turned_off_memory_is_not_used_and_not_added_to(chat):
    await chat.start(answer(known=["офис"]), text="I know офис")
    await chat.storage.memory.set_enabled("user:mannu", False)
    conversation, result = await chat.start(OFFERS_OFFICE)
    assert words_of(result) == ["офис", "зарплата"]
    # Inside its conversation "I know" works as always, and nothing is remembered.
    _, result = await chat.send(conversation, answer(known=["зарплата"]), text="I know зарплата")
    assert (words_of(result), result.remembered) == (["офис"], None)
    assert texts(await chat.storage.memory.known_words("user:mannu")) == ["офис"]


async def test_while_memory_is_off_for_everybody_the_chat_works_as_before():
    store = InMemoryMemoryStore()
    await store.add_known_words("user:mannu", "ru", ["зарплата"])  # from before it was turned off
    chat = Chat(store, available=False)
    _, result = await chat.start(answer(known=["офис"]), text="I know офис")
    assert result.remembered is None
    _, result = await chat.start(OFFERS_OFFICE)
    assert words_of(result) == ["офис", "зарплата"]
    assert texts(await store.known_words("user:mannu")) == ["зарплата"]


async def test_a_failed_turn_remembers_nothing_and_a_retry_remembers_once(chat):
    with pytest.raises(ModelUnavailable):
        await chat.start(RuntimeError("provider down"), text="I know офис")
    assert await chat.storage.memory.known_words("user:mannu") == []
    await chat.start(answer(known=["офис"]), text="I know офис")
    assert texts(await chat.storage.memory.known_words("user:mannu")) == ["офис"]


class BrokenStore(InMemoryMemoryStore):
    """A database that fails, or hangs, in the methods it is told to."""

    def __init__(self, *broken: str, hangs: bool = False):
        super().__init__()
        for name in broken:
            setattr(self, name, self._hang if hangs else self._fail)

    async def _fail(self, *_):
        raise ConnectionError("database down")

    async def _hang(self, *_):
        await asyncio.sleep(60)


@pytest.mark.parametrize("hangs", [False, True])
@pytest.mark.parametrize("broken", ["is_enabled", "known_words", "add_known_words"])
async def test_a_failing_memory_never_fails_the_reply(broken, hangs, monkeypatch):
    monkeypatch.setattr(memory, "MAX_SECONDS", 0.05)
    _, result = await Chat(BrokenStore(broken, hangs=hangs)).start(
        answer("Fine", known=["офис"], add=[SALARY]), text="I know офис"
    )
    assert (result.message, words_of(result), result.remembered) == ("Fine", ["зарплата"], None)
