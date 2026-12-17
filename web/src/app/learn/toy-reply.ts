import { BaseEvent, Event, EventType } from '@ag-ui/client';

/** A component the agent asked to show: its name is the tool's name, its props the tool's arguments. */
export interface ToyBlock {
  id: string;
  kind: string;
  /** The arguments so far, as JSON text: they arrive in pieces and parse only once complete. */
  argsText: string;
  props: Record<string, unknown> | null;
}

/** Everything one run has drawn so far. Each event makes a new one; nothing is changed in place. */
export interface ToyReply {
  status: 'idle' | 'running' | 'done' | 'error';
  text: string;
  words: string[];
  blocks: ToyBlock[];
  /** Every event type in arrival order, to show the stream beside the result. */
  log: string[];
}

export const emptyReply: ToyReply = { status: 'idle', text: '', words: [], blocks: [], log: [] };

/**
 * The reducer: the reply so far plus one event gives the next reply. Pure, so `scan` can run it and
 * a test can call it without a server.
 */
export function applyEvent(reply: ToyReply, baseEvent: BaseEvent): ToyReply {
  // `Event` is the union of every event shape; switching on `type` narrows it to one of them.
  const event = baseEvent as Event;
  const next = { ...reply, log: [...reply.log, event.type] };

  switch (event.type) {
    case EventType.RUN_STARTED:
      return { ...next, status: 'running' };
    case EventType.TEXT_MESSAGE_CONTENT:
      return { ...next, text: reply.text + event.delta };
    case EventType.STATE_SNAPSHOT:
      return { ...next, words: (event.snapshot as { words?: string[] }).words ?? [] };
    case EventType.TOOL_CALL_START:
      return {
        ...next,
        blocks: [
          ...reply.blocks,
          { id: event.toolCallId, kind: event.toolCallName, argsText: '', props: null },
        ],
      };
    case EventType.TOOL_CALL_ARGS:
      return {
        ...next,
        blocks: reply.blocks.map((block) =>
          block.id === event.toolCallId
            ? { ...block, argsText: block.argsText + event.delta }
            : block,
        ),
      };
    case EventType.TOOL_CALL_END:
      return {
        ...next,
        blocks: reply.blocks.map((block) =>
          block.id === event.toolCallId ? { ...block, props: JSON.parse(block.argsText) } : block,
        ),
      };
    case EventType.RUN_FINISHED:
      return { ...next, status: 'done' };
    case EventType.RUN_ERROR:
      return { ...next, status: 'error' };
    default:
      return next;
  }
}
