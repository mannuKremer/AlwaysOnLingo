"""Memory over HTTP: seeing it, deleting it, the switch, and who may. Everything is kept in memory; the
same fakes as the chat's route tests."""

# The `chat` fixture is imported from the chat's route tests; ruff sees each test's parameter as a second one.
# ruff: noqa: F811

import asyncio
from dataclasses import replace

import pytest
from test_chat import OFFICE, SALARY, answer
from test_chat_routes import DANA, MANNU, chat, start  # noqa: F401

from packs.access import Caller, get_caller
from packs.config import Settings, get_settings
from packs.deps import get_chat
from packs.main import app

ROUTES = [
    ("GET", "/memory"),
    ("PATCH", "/memory"),
    ("DELETE", "/memory"),
    ("DELETE", "/memory/known-words/00000000-0000-4000-8000-000000000000"),
]


def request(client, method: str, path: str):
    return client.request(method, path, json={"enabled": False} if method == "PATCH" else None)


@pytest.fixture
def remembering(chat):
    """The chat's fakes with long term memory on, and Mannu who already said they know two words."""
    client, as_, store, storage = chat
    storage = replace(storage, memory_available=True)
    app.dependency_overrides[get_chat] = lambda: storage
    as_(MANNU, answer(known=["офис"]))
    start(client, "I know офис")
    as_(MANNU, answer(known=["зарплата"]))
    start(client, "I know зарплата")
    return client, as_, store


def words(client) -> list[str]:
    return [known["word"] for known in client.get("/memory").json()["known_words"]]


def offered(client, as_) -> list[str]:
    """What a new conversation gets when the model offers both words."""
    as_(MANNU, answer(add=[OFFICE, SALARY]))
    return [w["word"] for w in start(client).json()["words"]]


def test_seeing_what_is_remembered_newest_first(remembering):
    client, _, store = remembering
    body = client.get("/memory").json()
    assert (body["available"], body["enabled"]) == (True, True)
    assert [(k["target"], k["word"]) for k in body["known_words"]] == [("ru", "зарплата"), ("ru", "офис")]
    assert store.used == 2  # the two messages; seeing is free


def test_deleting_one_word_lets_it_be_offered_again(remembering):
    client, as_, store = remembering
    office = client.get("/memory").json()["known_words"][1]
    assert client.delete(f"/memory/known-words/{office['id']}").status_code == 204
    assert client.delete(f"/memory/known-words/{office['id']}").status_code == 404
    assert client.delete("/memory/known-words/not-a-uuid").status_code == 404
    assert words(client) == ["зарплата"]
    assert store.used == 2  # deleting is free
    assert offered(client, as_) == ["офис"]


def test_deleting_everything_keeps_the_switch(remembering):
    client, as_, _ = remembering
    client.patch("/memory", json={"enabled": False})
    assert client.delete("/memory").status_code == 204
    assert client.delete("/memory").status_code == 204  # also when there is nothing
    body = client.get("/memory").json()
    assert (body["known_words"], body["enabled"]) == ([], False)
    assert offered(client, as_) == ["офис", "зарплата"]


def test_the_switch_stops_memory_without_deleting_it(remembering):
    client, as_, _ = remembering
    off = client.patch("/memory", json={"enabled": False})
    assert off.status_code == 200 and off.json()["enabled"] is False
    assert len(off.json()["known_words"]) == 2
    assert offered(client, as_) == ["офис", "зарплата"]
    assert client.patch("/memory", json={"enabled": True}).json()["enabled"] is True
    assert offered(client, as_) == []
    assert client.patch("/memory", json={}).status_code == 422


def test_another_user_sees_and_deletes_only_their_own(remembering):
    client, as_, _ = remembering
    office = client.get("/memory").json()["known_words"][1]
    as_(DANA)
    assert client.get("/memory").json() == {"available": True, "enabled": True, "known_words": []}
    assert client.delete(f"/memory/known-words/{office['id']}").status_code == 404
    client.delete("/memory")
    client.patch("/memory", json={"enabled": False})
    as_(MANNU)
    assert words(client) == ["зарплата", "офис"]
    assert client.get("/memory").json()["enabled"] is True


def test_what_is_there_can_be_deleted_while_memory_is_off_for_everybody(chat):
    client, as_, _, storage = chat  # memory_available is False, as before MEMORY_ENABLED is set
    as_(MANNU)
    asyncio.run(storage.memory.add_known_words(MANNU.id, "ru", ["офис"]))
    body = client.get("/memory").json()
    assert body["available"] is False
    assert [k["word"] for k in body["known_words"]] == ["офис"]
    assert client.delete("/memory").status_code == 204
    assert words(client) == []


@pytest.mark.parametrize(("method", "path"), ROUTES)
def test_the_iphone_key_has_no_memory(chat, method, path):
    client, as_, *_ = chat
    as_(Caller("app:ios", 100))
    assert request(client, method, path).status_code == 403


@pytest.mark.parametrize(("method", "path"), ROUTES)
def test_without_a_token_there_is_no_memory(chat, method, path):
    client, *_ = chat
    del app.dependency_overrides[get_caller]  # the real check
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, supabase_url="http://127.0.0.1:1", packs_api_key="k"
    )
    assert request(client, method, path).status_code == 401
