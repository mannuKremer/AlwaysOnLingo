"""A chat turn as AG-UI events: the shape a streamed turn takes on the wire.

Pure: no FastAPI, no model, no clock. The ids come in from the caller, so a test sees the same events
every time.
"""

from collections.abc import Sequence

from ag_ui.core import (
    BaseEvent,
    CustomEvent,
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
    ToolCallArgsEvent,
    ToolCallEndEvent,
    ToolCallStartEvent,
)

from .chat import StepProgress, TurnProgress, WordFound
from .errors import ModelUnavailable
from .models import MESSAGE_MAX, ChatRunState, Comparison

# Generative UI: a component the model chose to show is an AG-UI tool call. The tool's name names the
# component, its arguments are the component's inputs; the web app draws the ones it knows.
SHOW_COMPARISON = "show_comparison"

# The name of the CUSTOM event that carries a word found while the model writes (chat.WordFound).
WORD_FOUND = "word_found"

# The name of the CUSTOM event sent while a turn is quiet (a long research step), so the web app, which
# gives up after a while without an event, knows the turn is still on. It carries nothing.
HEARTBEAT = "heartbeat"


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


def progress_event(progress: TurnProgress) -> BaseEvent:
    """What the turn reports while it runs.

    A step (research, choose, check) is a step event by its name; the web app words it for the user.
    A word found is a CUSTOM event, not a STATE_DELTA: it is a preview, and the state is only what the
    snapshot at the end says (a retry, or the last check, may still change the list).
    """
    match progress:
        case StepProgress(step=step, finished=True):
            return StepFinishedEvent(step_name=step)
        case StepProgress(step=step):
            return StepStartedEvent(step_name=step)
        case WordFound(word=word):
            return CustomEvent(name=WORD_FOUND, value=word.model_dump(mode="json"))


def heartbeat() -> CustomEvent:
    return CustomEvent(name=HEARTBEAT, value=None)


def component_events(message_id: str, index: int, comparison: Comparison) -> list[BaseEvent]:
    """A comparison card as a tool call of the reply: start, its arguments as JSON, end. The arguments
    could stream in pieces; they are short and checked as a whole, so they go in one."""
    call_id = f"{message_id}-{SHOW_COMPARISON}-{index}"
    return [
        ToolCallStartEvent(
            tool_call_id=call_id, tool_call_name=SHOW_COMPARISON, parent_message_id=message_id
        ),
        ToolCallArgsEvent(tool_call_id=call_id, delta=comparison.model_dump_json()),
        ToolCallEndEvent(tool_call_id=call_id),
    ]


def turn_events(
    run: RunAgentInput,
    message_id: str,
    reply: str,
    state: ChatRunState,
    comparisons: Sequence[Comparison] = (),
) -> list[BaseEvent]:
    """A finished turn, in the order the web app draws it: the reply and its components, then the
    list, then done."""
    # The reply goes whole, at the end: a retry (the reply in another alphabet) could not take back
    # text already sent. It is short; the words are what the user waits for, and they stream.
    # AG-UI refuses an empty delta, so an empty reply is a message with no content events.
    content = [TextMessageContentEvent(message_id=message_id, delta=reply)] if reply else []
    return [
        TextMessageStartEvent(message_id=message_id, role="assistant"),
        *content,
        TextMessageEndEvent(message_id=message_id),
        *(event for i, c in enumerate(comparisons) for event in component_events(message_id, i, c)),
        StateSnapshotEvent(snapshot=state.model_dump(mode="json")),
        RunFinishedEvent(thread_id=run.thread_id, run_id=run.run_id),
    ]


def run_stopped() -> RunErrorEvent:
    """The end of a run the user stopped. The page has usually left the stream already."""
    return RunErrorEvent(code="stopped", message="Stopped.")


# What a failed run tells the user, by its code. The web app has its own words for each code (in the
# user's language); the message is for other AG-UI clients.
RUN_FAILURES: dict[str, str] = {
    "busy": "The word service is busy. Try again in a moment.",
    "unusable_answer": "The model could not answer this. Try again, or say it another way.",
    "timeout": "The answer took too long. Try again.",
    "failed": "Something went wrong. Try again.",
}


def run_failed(error: Exception) -> RunErrorEvent:
    """The end of a run that broke after it started. The code is the web app's problem name; the
    message never carries the error itself, which may hold provider details."""
    if isinstance(error, TimeoutError):
        # The turn ran out of its budget; nothing of it was saved, so a retry is safe.
        code = "timeout"
    elif isinstance(error, ModelUnavailable):
        code = error.problem
    else:
        code = "failed"
    return RunErrorEvent(code=code, message=RUN_FAILURES[code])
