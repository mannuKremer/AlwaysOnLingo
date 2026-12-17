"""A chat turn as AG-UI events: the shape a streamed turn takes on the wire.

Pure: no FastAPI, no model, no clock. The ids come in from the caller, so a test sees the same events
every time.
"""

from ag_ui.core import (
    BaseEvent,
    RunFinishedEvent,
    RunStartedEvent,
    StateSnapshotEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
)

from .models import ChatRunState


def turn_events(run_id: str, message_id: str, reply: str, state: ChatRunState) -> list[BaseEvent]:
    """A finished turn, in the order the web app draws it: the reply, then the list, then done.

    The conversation is the AG-UI thread, so a thread id is also the web address /conversations/<id>.
    """
    thread_id = state.conversation_id
    # One piece for now: the model answers all at once. Step 5 streams the reply as it is written.
    # AG-UI refuses an empty delta, so an empty reply is a message with no content events.
    content = [TextMessageContentEvent(message_id=message_id, delta=reply)] if reply else []
    return [
        RunStartedEvent(thread_id=thread_id, run_id=run_id),
        TextMessageStartEvent(message_id=message_id, role="assistant"),
        *content,
        TextMessageEndEvent(message_id=message_id),
        StateSnapshotEvent(snapshot=state.model_dump(mode="json")),
        RunFinishedEvent(thread_id=thread_id, run_id=run_id),
    ]
