"""The chat's HTTP routes: who may call, the quota, 404 for someone else's conversation, and a reload.
The caller, the quota store, the model and the storage are fakes; the storage keeps everything in memory."""

import pytest
from fastapi.testclient import TestClient
from langgraph.checkpoint.memory import InMemorySaver
from test_access import FakeStore
from test_chat import BOSS, OFFICE, SALARY, FakeChatModel, FakeResearcher, answer
from test_suggest import CATALOG

from packs.access import Caller, get_access_store, get_caller
from packs.chat import build_chat_graph
from packs.config import Settings, get_settings
from packs.conversations import ChatStorage, InMemoryConversationStore
from packs.deps import get_catalog, get_chat, get_chat_model, get_researcher
from packs.main import app

MANNU = Caller("user:mannu", 50)
DANA = Caller("user:dana", 50)


async def _nothing() -> None:
    pass


@pytest.fixture
def chat():
    """Returns a function that sets who calls and what the model answers, and the shared fakes."""
    storage = ChatStorage(build_chat_graph(InMemorySaver()), InMemoryConversationStore(), _nothing)
    store = FakeStore(invited=set())
    state = {"caller": MANNU, "model": FakeChatModel(), "researcher": None}

    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None)
    app.dependency_overrides[get_catalog] = lambda: CATALOG
    app.dependency_overrides[get_access_store] = lambda: store
    app.dependency_overrides[get_caller] = lambda: state["caller"]
    app.dependency_overrides[get_chat_model] = lambda: state["model"]
    app.dependency_overrides[get_chat] = lambda: storage
    app.dependency_overrides[get_researcher] = lambda: state["researcher"]

    def as_(caller: Caller, *answers, researcher=None):
        state["caller"] = caller
        state["researcher"] = researcher
        state["model"] = FakeChatModel(*answers)
        return state["model"]

    # No `with`: the app's lifespan (and a real database) is not needed, the storage is overridden.
    yield TestClient(app), as_, store, storage
    app.dependency_overrides.clear()


def start(client: TestClient, text: str = "a new job", **extra):
    return client.post("/conversations", json={"text": text, "target": "ru", "helper": "he", **extra})


def test_a_conversation_refines_its_list_across_turns(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer("Words for work", add=[OFFICE, BOSS]))
    first = start(client)
    assert first.status_code == 200
    body = first.json()
    conversation_id = body["conversation_id"]
    assert [(w["word"], w["verified"]) for w in body["words"]] == [("офис", True), ("начальник", False)]

    as_(MANNU, answer("Swapped one", remove=["начальник"], add=[SALARY]))
    second = client.post(f"/conversations/{conversation_id}/messages", json={"text": "more about money"})
    assert second.status_code == 200
    assert [w["word"] for w in second.json()["words"]] == ["офис", "зарплата"]
    assert (second.json()["added"], second.json()["removed"]) == (["зарплата"], ["начальник"])
    assert store.used == 2  # one request per message


def test_a_reload_gets_the_whole_conversation_without_counting(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer("Words for work", add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]

    page = client.get(f"/conversations/{conversation_id}")
    assert page.status_code == 200
    assert page.json() == {
        "id": conversation_id,
        "target": "ru",
        "helper": "he",
        "messages": [
            {"role": "user", "text": "a new job", "added": [], "removed": []},
            {"role": "assistant", "text": "Words for work", "added": ["офис"], "removed": []},
        ],
        "words": page.json()["words"],
        "known": [],
    }
    assert store.used == 1


def test_someone_elses_conversation_is_not_found(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer(add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]

    model = as_(DANA, answer(add=[BOSS]))
    assert client.get(f"/conversations/{conversation_id}").status_code == 404
    sent = client.post(f"/conversations/{conversation_id}/messages", json={"text": "hi"})
    assert sent.status_code == 404
    assert model.prompts == []  # nothing reached the model
    assert store.used == 1  # and nothing was counted


@pytest.mark.parametrize("conversation_id", ["not-a-uuid", "00000000-0000-4000-8000-000000000000"])
def test_an_unknown_conversation_is_not_found(chat, conversation_id):
    client, *_ = chat
    assert client.get(f"/conversations/{conversation_id}").status_code == 404


def test_the_iphone_key_cannot_chat(chat):
    client, as_, *_ = chat
    as_(Caller("app:ios", 100), answer())
    assert start(client).status_code == 403


def test_the_languages_are_checked_before_counting(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer())
    assert start(client, target="xx").status_code == 422
    assert start(client, helper="ru").status_code == 422
    assert store.used == 0


def test_a_failed_first_message_leaves_no_conversation_and_no_count(chat):
    client, as_, store, storage = chat
    as_(MANNU, RuntimeError("provider down"))
    assert start(client).status_code == 503
    assert store.used == 0
    assert storage.conversations._rows == {}


def test_the_languages_belong_to_the_conversation(chat):
    client, as_, _, _ = chat
    as_(MANNU, answer(add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]
    # A later message cannot change the track: it has no target or helper, and the prompt keeps Russian.
    model = as_(MANNU, answer())
    client.post(f"/conversations/{conversation_id}/messages", json={"text": "more", "target": "it"})
    assert "learn in Russian" in model.prompts[0]


def test_each_search_counts_in_the_quota(chat):
    client, as_, store, _ = chat
    researcher = FakeResearcher("notes", searches=2)
    as_(MANNU, answer(add=[OFFICE]), researcher=researcher)
    assert start(client, "words from the rain song").status_code == 200
    assert researcher.made == 2
    assert store.used == 3  # the message and two searches


def test_a_used_up_quota_stops_the_search_but_not_the_turn(chat):
    client, as_, store, _ = chat
    store.used = MANNU.daily_limit - 1  # room for the message only
    researcher = FakeResearcher(None, searches=2)
    as_(MANNU, answer("Words for the song's world", add=[OFFICE]), researcher=researcher)
    response = start(client, "words from the rain song")
    assert response.status_code == 200
    assert response.json()["message"] == "Words for the song's world"
    assert researcher.made == 0
    assert store.used == MANNU.daily_limit
