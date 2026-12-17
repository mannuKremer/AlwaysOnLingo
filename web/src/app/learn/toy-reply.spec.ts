import { BaseEvent, EventType } from '@ag-ui/client';
import { applyEvent, emptyReply } from './toy-reply';

describe('applyEvent', () => {
  it('builds a whole reply from a stream of events', () => {
    const events = [
      { type: EventType.RUN_STARTED, threadId: 't', runId: 'r' },
      { type: EventType.TEXT_MESSAGE_START, messageId: 'm', role: 'assistant' },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'm', delta: 'Words ' },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'm', delta: 'for you' },
      { type: EventType.TEXT_MESSAGE_END, messageId: 'm' },
      { type: EventType.STATE_SNAPSHOT, snapshot: { words: ['order', 'tip'] } },
      { type: EventType.TOOL_CALL_START, toolCallId: 'c', toolCallName: 'show_word_card' },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: 'c', delta: '{"concept_' },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: 'c', delta: 'id": "order"}' },
      { type: EventType.TOOL_CALL_END, toolCallId: 'c' },
      { type: EventType.RUN_FINISHED, threadId: 't', runId: 'r' },
    ] as BaseEvent[];

    const reply = events.reduce(applyEvent, emptyReply);

    expect(reply.status).toBe('done');
    expect(reply.text).toBe('Words for you');
    expect(reply.words).toEqual(['order', 'tip']);
    expect(reply.blocks).toEqual([
      {
        id: 'c',
        kind: 'show_word_card',
        argsText: '{"concept_id": "order"}',
        props: { concept_id: 'order' },
      },
    ]);
    expect(reply.log).toHaveLength(events.length);
  });

  it('leaves a component without props until its arguments are complete', () => {
    const reply = (
      [
        { type: EventType.TOOL_CALL_START, toolCallId: 'c', toolCallName: 'show_word_card' },
        { type: EventType.TOOL_CALL_ARGS, toolCallId: 'c', delta: '{"concept_' },
      ] as BaseEvent[]
    ).reduce(applyEvent, emptyReply);

    expect(reply.blocks[0].props).toBeNull();
  });
});
