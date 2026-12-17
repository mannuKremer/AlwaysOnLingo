import { BaseEvent, Event, EventType } from '@ag-ui/client';
import { ChatRunState } from '../api/types';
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
  /** The conversation after the turn: its id, title and words. Arrives once, near the end. */
  state: ChatRunState | null;
  problem?: ReplyProblem;
}

export const startingTurn: StreamedTurn = { status: 'running', step: null, text: '', state: null };

/** The codes a RUN_ERROR may carry; anything else is a plain failure. */
const RUN_PROBLEMS: readonly ReplyProblem[] = ['busy', 'failed'];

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
