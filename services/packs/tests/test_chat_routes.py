"""The chat's HTTP routes: who may call, the quota, 404 for someone else's conversation, and a reload.
The caller, the quota store, the model and the storage are fakes; the storage keeps everything in memory."""

import asyncio
import json
from dataclasses import replace

import httpx
import pytest
from fastapi.testclient import TestClient
from langgraph.checkpoint.memory import InMemorySaver
from test_access import FakeStore
from test_chat import BOSS, OFFICE, SALARY, FakeChatModel, FakeResearcher, SlowChatModel, answer
from test_suggest import CATALOG

from packs.access import Caller, get_access_store, get_caller
from packs.chat import build_chat_graph
from packs.config import Settings, get_settings
from packs.conversations import ChatStorage, InMemoryConversationStore
from packs.deps import get_catalog, get_chat, get_chat_model, get_researcher
from packs.main import app
from packs.routes import chat as chat_routes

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


def run_body(text: str, thread_id: str = "new", **forwarded) -> dict:
    return {
        "threadId": thread_id,
        "runId": "r1",
        "state": {},
        "messages": [{"id": "u1", "role": "user", "content": text}],
        "tools": [],
        "context": [],
        "forwardedProps": forwarded,
    }


def events(response) -> list[dict]:
    """The SSE frames of a response, each `data: {json}` line as a dict."""
    return [json.loads(line.removeprefix("data: ")) for line in response.text.splitlines() if line]


def start_run(client: TestClient, text: str = "a new job", **forwarded):
    return client.post(
        "/conversations/runs", json=run_body(text, **{"target": "ru", "helper": "he", **forwarded})
    )


def send_run(client: TestClient, conversation_id: str, text: str = "more", **forwarded):
    return client.post(
        f"/conversations/{conversation_id}/runs", json=run_body(text, conversation_id, **forwarded)
    )


class Turn:
    """A streamed turn read as one answer: the state it ended with, and its reply as "message".
    A run refused before it started is a plain HTTP error, read as its JSON body."""

    def __init__(self, response):
        self.status_code = response.status_code
        self.response = response

    def json(self) -> dict:
        if self.status_code != 200:
            return self.response.json()
        sent = events(self.response)
        state = next(event["snapshot"] for event in sent if event["type"] == "STATE_SNAPSHOT")
        reply = "".join(event["delta"] for event in sent if event["type"] == "TEXT_MESSAGE_CONTENT")
        return {**state, "message": reply}


def start(client: TestClient, text: str = "a new job", **forwarded) -> Turn:
    return Turn(start_run(client, text, **forwarded))


def send(client: TestClient, conversation_id: str, text: str = "more") -> Turn:
    return Turn(send_run(client, conversation_id, text))


def test_a_conversation_refines_its_list_across_turns(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer("Words for work", add=[OFFICE, BOSS]))
    first = start(client)
    assert first.status_code == 200
    body = first.json()
    conversation_id = body["conversation_id"]
    assert [(w["word"], w["verified"]) for w in body["words"]] == [("офис", True), ("начальник", False)]

    as_(MANNU, answer("Swapped one", remove=["начальник"], add=[SALARY]))
    second = send(client, conversation_id, "more about money")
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
        "title": None,
        "target": "ru",
        "helper": "he",
        "messages": [
            {
                "role": "user",
                "text": "a new job",
                "added": [],
                "removed": [],
                "already_known": [],
                "comparisons": [],
            },
            {
                "role": "assistant",
                "text": "Words for work",
                "added": ["офис"],
                "removed": [],
                "already_known": [],
                "comparisons": [],
            },
        ],
        "words": page.json()["words"],
        "known": [],
        "saved_list": None,
    }
    assert store.used == 1


def test_someone_elses_conversation_is_not_found(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer(add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]

    model = as_(DANA, answer(add=[BOSS]))
    assert client.get(f"/conversations/{conversation_id}").status_code == 404
    assert send(client, conversation_id, "hi").status_code == 404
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


def test_the_languages_belong_to_the_conversation(chat):
    client, as_, _, _ = chat
    as_(MANNU, answer(add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]
    # A later turn cannot change the track: a target in its settings is ignored, the prompt keeps Russian.
    model = as_(MANNU, answer())
    send_run(client, conversation_id, target="it")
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


# --- The list of conversations: titles, rename, delete ---


def test_the_first_answer_names_the_conversation_and_a_later_one_never_renames_it(chat):
    client, as_, _, _ = chat
    model = as_(MANNU, answer("Words for work", add=[OFFICE], title="A new job"))
    first = start(client)
    assert first.json()["title"] == "A new job"
    assert "a short title for the whole conversation" in model.prompts[0]

    model = as_(MANNU, answer(add=[BOSS], title="Something else"))
    second = send(client, first.json()["conversation_id"])
    assert second.json()["title"] == "A new job"
    assert "title: always null" in model.prompts[0]  # not even asked


def test_a_greeting_leaves_the_title_for_the_next_turn(chat):
    client, as_, _, _ = chat
    as_(MANNU, answer("What would you like to learn?"))
    first = start(client, "hello")
    assert first.json()["title"] is None

    model = as_(MANNU, answer(add=[OFFICE], title="A new job"))
    second = send(client, first.json()["conversation_id"], "a new job")
    assert "a short title for the whole conversation" in model.prompts[0]
    assert second.json()["title"] == "A new job"
    assert client.get(f"/conversations/{first.json()['conversation_id']}").json()["title"] == "A new job"


def test_the_list_is_mine_newest_first_and_free(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer(title="Work"), answer(title="Money"))
    older = start(client).json()["conversation_id"]
    newer = start(client).json()["conversation_id"]
    as_(DANA, answer(title="Dana's"))
    start(client)

    as_(MANNU)
    listed = client.get("/conversations").json()
    assert [(c["id"], c["title"]) for c in listed] == [(newer, "Money"), (older, "Work")]
    assert set(listed[0]) == {"id", "title", "target", "helper", "updated_at"}
    assert (listed[0]["target"], listed[0]["helper"]) == ("ru", "he")

    # A new turn moves a conversation to the top.
    as_(MANNU, answer())
    send(client, older)
    assert [c["id"] for c in client.get("/conversations").json()] == [older, newer]
    assert store.used == 4  # three first messages and one turn; listing is free


def test_a_rename_is_trimmed_kept_and_wins_over_the_model(chat):
    client, as_, _, _ = chat
    as_(MANNU, answer("What would you like?"))
    conversation_id = start(client, "hello").json()["conversation_id"]

    renamed = client.patch(f"/conversations/{conversation_id}", json={"title": "  My trip  "})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "My trip"

    # The conversation has a title now, so the model is not asked for one and cannot replace it.
    model = as_(MANNU, answer(add=[OFFICE], title="A new job"))
    assert send(client, conversation_id, "a new job").json()["title"] == "My trip"
    assert "title: always null" in model.prompts[0]


@pytest.mark.parametrize("title", ["", "   ", "x" * 81])
def test_a_rename_must_have_1_to_80_characters(chat, title):
    client, as_, _, _ = chat
    as_(MANNU, answer())
    conversation_id = start(client).json()["conversation_id"]
    assert client.patch(f"/conversations/{conversation_id}", json={"title": title}).status_code == 422


def test_delete_removes_the_row_and_the_checkpoints(chat):
    client, as_, _, storage = chat
    as_(MANNU, answer(add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]
    assert storage.graph.checkpointer.storage.get(conversation_id)

    assert client.delete(f"/conversations/{conversation_id}").status_code == 204
    assert client.get(f"/conversations/{conversation_id}").status_code == 404
    assert client.get("/conversations").json() == []
    assert storage.conversations._rows == {}
    assert storage.graph.checkpointer.storage.get(conversation_id) is None  # LangGraph's state too


def test_strangers_cannot_rename_or_delete(chat):
    client, as_, _, storage = chat
    as_(MANNU, answer(add=[OFFICE], title="Mine"))
    conversation_id = start(client).json()["conversation_id"]

    as_(DANA)
    assert client.patch(f"/conversations/{conversation_id}", json={"title": "Hers"}).status_code == 404
    assert client.delete(f"/conversations/{conversation_id}").status_code == 404
    assert client.get("/conversations").json() == []
    assert storage.conversations._rows[conversation_id].title == "Mine"


@pytest.mark.parametrize(
    ("method", "path"),
    [("get", "/conversations"), ("patch", "/conversations/x"), ("delete", "/conversations/x")],
)
def test_the_iphone_key_has_no_list(chat, method, path):
    client, as_, *_ = chat
    as_(Caller("app:ios", 100))
    kwargs = {"json": {"title": "x"}} if method == "patch" else {}
    assert getattr(client, method)(path, **kwargs).status_code == 403


# The streamed runs, event by event.


def test_a_streamed_turn_is_the_same_turn_as_events(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer("Words for work", add=[OFFICE, BOSS]))

    response = start_run(client)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    sent = events(response)
    assert [(event["type"], event.get("stepName") or event.get("name")) for event in sent] == [
        ("RUN_STARTED", None),
        ("STEP_STARTED", "choose"),
        # The first word, as soon as the model started the second one; the last comes with the list.
        ("CUSTOM", "word_found"),
        ("STEP_FINISHED", "choose"),
        ("STEP_STARTED", "check"),
        ("STEP_FINISHED", "check"),
        ("TEXT_MESSAGE_START", None),
        ("TEXT_MESSAGE_CONTENT", None),
        ("TEXT_MESSAGE_END", None),
        ("STATE_SNAPSHOT", None),
        ("RUN_FINISHED", None),
    ]
    assert sent[2]["value"]["word"] == "офис"
    assert sent[7]["delta"] == "Words for work"
    snapshot = sent[9]["snapshot"]
    assert [w["word"] for w in snapshot["words"]] == ["офис", "начальник"]
    assert store.used == 1

    # The conversation it started is a normal one: the next streamed turn continues it.
    as_(MANNU, answer("Swapped one", remove=["начальник"], add=[SALARY]))
    conversation_id = snapshot["conversation_id"]
    second = send_run(client, conversation_id, "more about money")
    assert [w["word"] for w in events(second)[-2]["snapshot"]["words"]] == ["офис", "зарплата"]
    assert store.used == 2


def test_a_failed_streamed_turn_ends_with_run_error_and_no_count(chat):
    client, as_, store, storage = chat
    as_(MANNU, RuntimeError("provider down"))

    response = start_run(client)

    # The 200 and RUN_STARTED were already sent when the model failed.
    assert response.status_code == 200
    started, choosing, error = events(response)
    assert started["type"] == "RUN_STARTED"
    # The step that failed started and never finished.
    assert (choosing["type"], choosing["stepName"]) == ("STEP_STARTED", "choose")
    # A provider that is down is not "busy": waiting a moment may not help.
    assert (error["type"], error["code"]) == ("RUN_ERROR", "failed")
    assert "provider down" not in error["message"]
    assert store.used == 0
    assert storage.conversations._rows == {}


def test_a_streamed_run_is_refused_before_it_starts(chat):
    client, as_, store, _ = chat
    model = as_(MANNU, answer())
    assert start_run(client, target="xx").status_code == 422  # an unknown language
    assert client.post("/conversations/runs", json=run_body("a new job")).status_code == 422  # no languages
    assert client.post("/conversations/runs", json={"text": "not a run"}).status_code == 422

    as_(DANA, answer())
    stranger = send_run(client, "00000000-0000-4000-8000-000000000000", "hi")
    assert stranger.status_code == 404

    as_(Caller("app:ios", 100), answer())
    assert start_run(client).status_code == 403
    assert model.prompts == []
    assert store.used == 0


def test_a_streamed_turn_with_research_reports_it_first(chat):
    client, as_, *_ = chat
    as_(MANNU, answer("Words for work", add=[OFFICE]), researcher=FakeResearcher("notes", searches=0))

    steps = [event["stepName"] for event in events(start_run(client)) if event["type"] == "STEP_STARTED"]

    assert steps == ["research", "choose", "check"]


def test_a_turn_past_its_budget_ends_with_a_timeout_and_no_count(chat):
    client, _, store, storage = chat
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, turn_timeout_seconds=0.05)
    app.dependency_overrides[get_chat_model] = lambda: SlowChatModel(answer(add=[OFFICE]), delay=5)

    sent = events(start_run(client))

    assert (sent[-1]["type"], sent[-1]["code"]) == ("RUN_ERROR", "timeout")
    assert store.used == 0
    assert storage.conversations._rows == {}


def test_a_quiet_turn_sends_heartbeats(chat, monkeypatch):
    client, *_ = chat
    monkeypatch.setattr(chat_routes, "HEARTBEAT_SECONDS", 0.01)
    app.dependency_overrides[get_chat_model] = lambda: SlowChatModel(answer(add=[OFFICE]), delay=0.2)

    sent = events(start_run(client))

    assert {"type": "CUSTOM", "name": "heartbeat", "value": None} in sent
    assert sent[-1]["type"] == "RUN_FINISHED"


def test_a_conversation_answers_one_message_at_a_time(chat):
    client, as_, store, _ = chat
    as_(MANNU, answer(add=[OFFICE]))
    conversation_id = start(client).json()["conversation_id"]
    model = as_(MANNU, answer(add=[SALARY]))

    # As if the page gave up on a turn that is still running, and sent again.
    chat_routes._busy_conversations.add(conversation_id)
    try:
        assert send_run(client, conversation_id).status_code == 409
    finally:
        chat_routes._busy_conversations.discard(conversation_id)
    assert model.prompts == []
    assert store.used == 1

    assert send(client, conversation_id).status_code == 200
    assert conversation_id not in chat_routes._busy_conversations


@pytest.mark.anyio
async def test_stop_stops_the_turn_and_gives_the_request_back(chat):
    _, _, store, storage = chat
    app.dependency_overrides[get_chat_model] = lambda: SlowChatModel(answer(add=[OFFICE]), delay=5)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        body = run_body("a new job", target="ru", helper="he")
        turn = asyncio.create_task(client.post("/conversations/runs", json=body))
        while "r1" not in chat_routes._stoppable_turns:
            await asyncio.sleep(0.01)

        # Someone else cannot stop it; the owner can.
        app.dependency_overrides[get_caller] = lambda: DANA
        assert (await client.delete("/conversations/runs/r1")).status_code == 204
        assert not turn.done()
        app.dependency_overrides[get_caller] = lambda: MANNU
        assert (await client.delete("/conversations/runs/r1")).status_code == 204

        sent = events(await asyncio.wait_for(turn, 2))

    assert (sent[-1]["type"], sent[-1]["code"]) == ("RUN_ERROR", "stopped")
    assert store.used == 0
    assert storage.conversations._rows == {}
    assert "r1" not in chat_routes._stoppable_turns


def test_stopping_a_turn_that_ended_is_fine(chat):
    client, *_ = chat
    assert client.delete("/conversations/runs/no-such-run").status_code == 204


def test_the_state_says_what_was_remembered(chat):
    client, as_, _, storage = chat
    with_memory = replace(storage, memory_available=True)
    app.dependency_overrides[get_chat] = lambda: with_memory
    as_(MANNU, answer(known=["офис"]))
    remembered = start(client, "I know офис").json()["remembered"]
    assert [(k["target"], k["word"]) for k in remembered["known_words"]] == [("ru", "офис")]
    assert remembered["forgotten"] == []
