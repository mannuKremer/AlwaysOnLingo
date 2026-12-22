// From core, not client: the event types are a small module, and the client (with its protobuf and
// schemas) loads only when a run starts (ChatRuns).
import { BaseEvent, Event, EventType } from '@ag-ui/core';
import { ChatRunState, SuggestedWord } from '../api/types';
import { ReplyProblem } from './chat-session';

/** One chat turn as it streams in: what the page can draw at this moment. */
export interface StreamedTurn {
  status: 'running' | 'done' | 'error';
  /**
   * The part of the turn under way, by the service's name for it (research, choose, check), or null
   * between parts. A plain string: the page words the names it knows and shows nothing for others.
   */
  step: string | null;
  /** The bot's reply so far. */
  text: string;
  /**
   * Words the service found while the model was still writing, in the order they came: a preview of
   * what the turn adds. The state at the end is the list; it may differ (the last word, a retry).
   */
  found: SuggestedWord[];
  /**
   * Components the reply asked for, as AG-UI tool calls: the tool's name and its arguments, which
   * arrive as JSON text in pieces and are read once the call ends (props stays null until then, and
   * when the text is not JSON).
   */
  calls: ToolCall[];
  /** The conversation after the turn: its id, title and words. Arrives once, near the end. */
  state: ChatRunState | null;
  problem?: ReplyProblem;
}

export interface ToolCall {
  id: string;
  name: string;
  args: string;
  props: unknown;
}

export const startingTurn: StreamedTurn = {
  status: 'running',
  step: null,
  text: '',
  found: [],
  calls: [],
  state: null,
};

/** Changes the call with this id; the others stay as they are. */
function updateCall(turn: StreamedTurn, id: string, change: (call: ToolCall) => ToolCall) {
  return { ...turn, calls: turn.calls.map((call) => (call.id === id ? change(call) : call)) };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The name of the CUSTOM event that carries a word found while the model writes. */
export const WORD_FOUND = 'word_found';

/** The codes a RUN_ERROR may carry; anything else is a plain failure. 'timeout': the turn or the model
 * ran out of time, and nothing of it was saved. */
const RUN_PROBLEMS: readonly ReplyProblem[] = ['busy', 'unusable_answer', 'timeout', 'failed'];

/**
 * The reducer: the turn so far plus one event gives the next turn. Pure, so `scan` can run it and a
 * test can call it without a server. Events it does not draw leave the turn as it is.
 */
export function applyTurnEvent(turn: StreamedTurn, baseEvent: BaseEvent): StreamedTurn {
  const event = baseEvent as Event;
  switch (event.type) {
    case EventType.STEP_STARTED:
      return { ...turn, step: event.stepName };
    case EventType.STEP_FINISHED:
      return turn.step === event.stepName ? { ...turn, step: null } : turn;
    case EventType.TEXT_MESSAGE_CONTENT:
      return { ...turn, text: turn.text + event.delta };
    case EventType.CUSTOM: {
      // Others, like the service's heartbeat while a step is quiet, only show the turn is still on.
      if (event.name !== WORD_FOUND) return turn;
      const word = event.value as SuggestedWord;
      // A retry may find the same word again: once is enough.
      return turn.found.some((found) => found.word === word.word)
        ? turn
        : { ...turn, found: [...turn.found, word] };
    }
    case EventType.TOOL_CALL_START:
      return {
        ...turn,
        calls: [
          ...turn.calls,
          { id: event.toolCallId, name: event.toolCallName, args: '', props: null },
        ],
      };
    case EventType.TOOL_CALL_ARGS:
      return updateCall(turn, event.toolCallId, (call) => ({
        ...call,
        args: call.args + event.delta,
      }));
    case EventType.TOOL_CALL_END:
      return updateCall(turn, event.toolCallId, (call) => ({ ...call, props: parsed(call.args) }));
    case EventType.STATE_SNAPSHOT:
      return { ...turn, state: event.snapshot as ChatRunState };
    case EventType.RUN_FINISHED:
      return { ...turn, status: 'done', step: null };
    case EventType.RUN_ERROR: {
      const code = event.code as ReplyProblem | undefined;
      const problem = code && RUN_PROBLEMS.includes(code) ? code : 'failed';
      return { ...turn, status: 'error', step: null, problem };
    }
    default:
      return turn;
  }
}
