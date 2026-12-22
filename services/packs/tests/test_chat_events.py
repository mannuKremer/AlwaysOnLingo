import pytest
from ag_ui.core import EventType, RunAgentInput, UserMessage
from ag_ui.encoder import EventEncoder

from packs.chat import StepProgress, WordFound
from packs.chat_events import progress_event, run_failed, run_started, run_text, turn_events
from packs.errors import ModelUnavailable
from packs.models import ChatRunState, ComparedWord, Comparison, StartChatRunInput, SuggestedWord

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


def test_the_text_is_the_last_user_message_trimmed():
    assert run_text(run("first", "  a new job  ")) == "a new job"


@pytest.mark.parametrize("texts", [(), ("   ",), ("x" * 2001,)], ids=["none", "blank", "too long"])
def test_a_run_without_a_usable_text_is_refused(texts):
    with pytest.raises(ValueError):
        run_text(run(*texts))


def test_a_starting_run_carries_its_settings_typed():
    body = run("a new job").model_dump(by_alias=True)
    started = StartChatRunInput.model_validate(
        {**body, "forwardedProps": {"target": "ru", "helper": "he", "level": 2}}
    )

    settings = started.forwarded_props
    assert (settings.target, settings.helper, settings.level, settings.locale) == ("ru", "he", 2, "en")


@pytest.mark.parametrize("forwarded", [{"target": "ru"}, {"target": "ru", "helper": "he", "level": 9}])
def test_a_starting_run_without_usable_settings_is_refused(forwarded):
    body = run("a new job").model_dump(by_alias=True)
    with pytest.raises(ValueError):
        StartChatRunInput.model_validate({**body, "forwardedProps": forwarded})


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


def test_a_failure_is_named_by_its_problem_without_its_details():
    class RateLimited(Exception):
        status_code = 429

    busy = run_failed(ModelUnavailable("model-x", RateLimited("secret provider detail")))
    unusable = run_failed(ModelUnavailable("model-x", ValueError("secret broken JSON")))
    down = run_failed(ModelUnavailable("model-x", RuntimeError("secret provider detail")))
    failed = run_failed(RuntimeError("secret detail"))
    late = run_failed(TimeoutError())

    slow = run_failed(ModelUnavailable("model-x", TimeoutError()))

    assert [e.code for e in (busy, unusable, down, failed, late, slow)] == [
        "busy",
        "unusable_answer",
        "failed",
        "failed",
        "timeout",
        "timeout",
    ]
    assert "secret" not in busy.message + unusable.message + down.message + failed.message


def test_a_step_is_started_then_finished_by_its_name():
    started = progress_event(StepProgress("research", finished=False))
    finished = progress_event(StepProgress("research", finished=True))

    assert (started.type, started.step_name) == (EventType.STEP_STARTED, "research")
    assert (finished.type, finished.step_name) == (EventType.STEP_FINISHED, "research")


def test_a_word_found_is_a_custom_event_with_the_word():
    event = progress_event(WordFound(ORDER))

    assert (event.type, event.name) == (EventType.CUSTOM, "word_found")
    assert event.value["word"] == "order"
    assert event.value["verified"] is True


def test_a_comparison_card_is_a_tool_call_of_the_reply():
    card = Comparison(
        words=[ComparedWord(word="чашка", translation="כוס"), ComparedWord(word="кружка", translation="ספל")],
        difference="A mug is bigger",
    )

    sent = turn_events(run("hi"), "m1", "Words", state(), [card])

    types = [event.type for event in sent]
    assert types[3:6] == [EventType.TOOL_CALL_START, EventType.TOOL_CALL_ARGS, EventType.TOOL_CALL_END]
    assert (sent[3].tool_call_name, sent[3].parent_message_id) == ("show_comparison", "m1")
    assert Comparison.model_validate_json(sent[4].delta) == card
