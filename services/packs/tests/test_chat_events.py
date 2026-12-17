from ag_ui.core import EventType
from ag_ui.encoder import EventEncoder

from packs.chat_events import turn_events
from packs.models import ChatRunState, SuggestedWord

ORDER = SuggestedWord(word="order", translation="הזמנה", level=2, reason="At the counter", verified=True)


def state(**changes) -> ChatRunState:
    return ChatRunState(
        conversation_id="c1",
        title="Café job",
        words=[ORDER],
        added=["order"],
        removed=[],
        model="test-model",
    ).model_copy(update=changes)


def test_a_turn_is_a_reply_then_the_list_then_done():
    events = turn_events("r1", "m1", "One word for the counter.", state())

    assert [event.type for event in events] == [
        EventType.RUN_STARTED,
        EventType.TEXT_MESSAGE_START,
        EventType.TEXT_MESSAGE_CONTENT,
        EventType.TEXT_MESSAGE_END,
        EventType.STATE_SNAPSHOT,
        EventType.RUN_FINISHED,
    ]
    started, _, content, *_, snapshot, finished = events
    # The conversation is the thread: the same id the web app has in its address.
    assert (started.thread_id, started.run_id) == ("c1", "r1")
    assert (finished.thread_id, finished.run_id) == ("c1", "r1")
    assert content.delta == "One word for the counter."
    assert snapshot.snapshot["words"][0]["word"] == "order"
    assert snapshot.snapshot["added"] == ["order"]


def test_an_empty_reply_sends_no_content():
    events = turn_events("r1", "m1", "", state())

    assert EventType.TEXT_MESSAGE_CONTENT not in [event.type for event in events]


def test_the_snapshot_is_json_on_the_wire():
    snapshot = turn_events("r1", "m1", "Hi", state())[4]

    frame = EventEncoder().encode(snapshot)

    # One SSE frame, camelCase on the AG-UI envelope, our own snake_case inside the snapshot.
    assert frame.startswith('data: {"type":"STATE_SNAPSHOT","snapshot":{"conversation_id":"c1"')
    assert frame.endswith("\n\n")
