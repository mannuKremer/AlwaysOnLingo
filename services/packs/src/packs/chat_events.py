"""A chat turn as AG-UI events: the shape a streamed turn takes on the wire.

Pure: no FastAPI, no model, no clock. The ids come in from the caller, so a test sees the same events
every time.
"""

from ag_ui.core import (
    BaseEvent,
    RunAgentInput,
    RunErrorEvent,
    RunFinishedEvent,
    RunStartedEvent,
    StateSnapshotEvent,
    StepFinishedEvent,
    StepStartedEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
)

from .chat import StepProgress
from .errors import ModelUnavailable
from .models import MESSAGE_MAX, ChatRunState


def run_text(run: RunAgentInput) -> str:
    """The user's message of the turn: the run's last user message. Its settings are already checked,
    typed in forwardedProps (ChatRunInput, StartChatRunInput).

    Raises ValueError when there is no text message, or it is empty or too long.
    """
    texts = [m.content.strip() for m in run.messages if m.role == "user" and isinstance(m.content, str)]
    if not texts or not texts[-1]:
        raise ValueError("The run has no user message")
    if len(texts[-1]) > MESSAGE_MAX:
        raise ValueError(f"The message is longer than {MESSAGE_MAX} characters")
    return texts[-1]


def run_started(run: RunAgentInput) -> RunStartedEvent:
    """Sent before the model is asked, so the page knows at once that the turn is on its way.

    It echoes the run's own ids, as AG-UI asks. For a new conversation the client cannot know the
    conversation's id yet; it arrives in the state snapshot.
    """
    return RunStartedEvent(thread_id=run.thread_id, run_id=run.run_id)


def step_event(progress: StepProgress) -> StepStartedEvent | StepFinishedEvent:
    """A part of the turn, by its name (research, choose, check). The web app words it for the user."""
    if progress.finished:
        return StepFinishedEvent(step_name=progress.step)
    return StepStartedEvent(step_name=progress.step)


def turn_events(run: RunAgentInput, message_id: str, reply: str, state: ChatRunState) -> list[BaseEvent]:
    """A finished turn, in the order the web app draws it: the reply, then the list, then done."""
    # One piece for now: the model answers all at once. Step 5 streams the reply as it is written.
    # AG-UI refuses an empty delta, so an empty reply is a message with no content events.
    content = [TextMessageContentEvent(message_id=message_id, delta=reply)] if reply else []
    return [
        TextMessageStartEvent(message_id=message_id, role="assistant"),
        *content,
        TextMessageEndEvent(message_id=message_id),
        StateSnapshotEvent(snapshot=state.model_dump(mode="json")),
        RunFinishedEvent(thread_id=run.thread_id, run_id=run.run_id),
    ]


def run_failed(error: Exception) -> RunErrorEvent:
    """The end of a run that broke after it started. The code is the web app's problem name; the
    message never carries the error itself, which may hold provider details."""
    if isinstance(error, ModelUnavailable):
        return RunErrorEvent(code="busy", message="The word service is busy. Try again in a moment.")
    return RunErrorEvent(code="failed", message="Something went wrong. Try again.")
