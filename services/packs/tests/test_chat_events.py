import pytest
from ag_ui.core import EventType, RunAgentInput, UserMessage
from ag_ui.encoder import EventEncoder

from packs.chat import StepProgress
from packs.chat_events import chat_request, run_failed, run_started, step_event, turn_events
from packs.errors import ModelUnavailable
from packs.models import ChatMessageRequest, ChatRunState, StartConversationRequest, SuggestedWord

ORDER = SuggestedWord(word="order", translation="הזמנה", level=2, reason="At the counter", verified=True)


def run(*texts: str, **forwarded) -> RunAgentInput:
    return RunAgentInput(
        thread_id="t1",
        run_id="r1",
        state={},
        messages=[UserMessage(id=f"u{i}", content=text) for i, text in enumerate(texts)],
        tools=[],
        context=[],
        forwarded_props=forwarded,
    )


def state(**changes) -> ChatRunState:
    return ChatRunState(
        conversation_id="c1",
        title="Café job",
        words=[ORDER],
        added=["order"],
        removed=[],
        model="test-model",
    ).model_copy(update=changes)


def test_the_request_is_the_last_user_message_and_the_forwarded_settings():
    request = chat_request(
        run("first", "a new job", target="ru", helper="he", level=2), StartConversationRequest
    )

    assert (request.text, request.target, request.helper, request.level) == ("a new job", "ru", "he", 2)


@pytest.mark.parametrize(
    ("texts", "forwarded"),
    [((), {}), (("hi",), {"level": 9}), (("a new job",), {"target": "ru"})],
    ids=["no message", "bad level", "no helper"],
)
def test_a_run_without_a_usable_request_is_refused(texts, forwarded):
    with pytest.raises(ValueError):
        chat_request(run(*texts, **forwarded), StartConversationRequest)


def test_the_run_starts_with_its_own_ids():
    started = run_started(run("hi"))

    assert (started.thread_id, started.run_id) == ("t1", "r1")


def test_a_turn_is_a_reply_then_the_list_then_done():
    events = turn_events(run("hi"), "m1", "One word for the counter.", state())

    assert [event.type for event in events] == [
        EventType.TEXT_MESSAGE_START,
        EventType.TEXT_MESSAGE_CONTENT,
        EventType.TEXT_MESSAGE_END,
        EventType.STATE_SNAPSHOT,
        EventType.RUN_FINISHED,
    ]
    _, content, _, snapshot, finished = events
    assert content.delta == "One word for the counter."
    assert snapshot.snapshot["conversation_id"] == "c1"
    assert snapshot.snapshot["words"][0]["word"] == "order"
    assert (finished.thread_id, finished.run_id) == ("t1", "r1")


def test_an_empty_reply_sends_no_content():
    events = turn_events(run("hi"), "m1", "", state())

    assert EventType.TEXT_MESSAGE_CONTENT not in [event.type for event in events]


def test_the_snapshot_is_json_on_the_wire():
    snapshot = turn_events(run("hi"), "m1", "Hi", state())[3]

    frame = EventEncoder().encode(snapshot)

    # One SSE frame, camelCase on the AG-UI envelope, our own snake_case inside the snapshot.
    assert frame.startswith('data: {"type":"STATE_SNAPSHOT","snapshot":{"conversation_id":"c1"')
    assert frame.endswith("\n\n")


def test_a_failure_says_busy_or_failed_without_its_details():
    busy = run_failed(ModelUnavailable("model-x", RuntimeError("secret provider detail")))
    failed = run_failed(RuntimeError("secret detail"))

    assert busy.code == "busy"
    assert failed.code == "failed"
    assert "secret" not in busy.message + failed.message


def test_a_continuing_turn_needs_only_the_text():
    request = chat_request(run("more about money", locale="he"), ChatMessageRequest)

    assert (request.text, request.locale, request.level) == ("more about money", "he", None)


def test_a_step_is_started_then_finished_by_its_name():
    started = step_event(StepProgress("research", finished=False))
    finished = step_event(StepProgress("research", finished=True))

    assert (started.type, started.step_name) == (EventType.STEP_STARTED, "research")
    assert (finished.type, finished.step_name) == (EventType.STEP_FINISHED, "research")
