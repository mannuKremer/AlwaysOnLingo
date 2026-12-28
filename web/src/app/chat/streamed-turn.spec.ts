import { BaseEvent, EventType } from '@ag-ui/client';
import { ChatRunState, SuggestedWord } from '../api/types';
import { applyTurnEvent, startingTurn } from './streamed-turn';

const STATE: ChatRunState = {
  conversation_id: 'c1',
  title: 'Café job',
  words: [],
  added: [],
  removed: [],
  already_known: [],
  model: 'test-model',
};

const replay = (...events: object[]) =>
  (events as BaseEvent[]).reduce(applyTurnEvent, startingTurn);

const found = (word: string) => ({
  type: EventType.CUSTOM,
  name: 'word_found',
  value: { word, translation: word, level: 1, reason: '', verified: true } as SuggestedWord,
});

describe('applyTurnEvent', () => {
  it('reads a tool call once it ends, its arguments joined from their pieces', () => {
    const started = replay(
      { type: EventType.TOOL_CALL_START, toolCallId: 'c1', toolCallName: 'show_comparison' },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: 'c1', delta: '{"difference": ' },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: 'c1', delta: '"A mug is bigger"}' },
    );
    expect(started.calls[0].props).toBeNull();

    const ended = applyTurnEvent(started, {
      type: EventType.TOOL_CALL_END,
      toolCallId: 'c1',
    } as BaseEvent);
    expect(ended.calls).toEqual([
      {
        id: 'c1',
        name: 'show_comparison',
        args: '{"difference": "A mug is bigger"}',
        props: { difference: 'A mug is bigger' },
      },
    ]);
  });

  it('collects the words found while the model writes, each once', () => {
    const turn = replay(
      found('офис'),
      found('стол'),
      found('офис'), // again, from a retry
      { type: EventType.CUSTOM, name: 'something_else', value: {} },
    );

    expect(turn.found.map((word) => word.word)).toEqual(['офис', 'стол']);
    expect(turn.status).toBe('running');
  });

  it('builds a whole turn from its events', () => {
    const turn = replay(
      { type: EventType.RUN_STARTED, threadId: 't', runId: 'r' },
      { type: EventType.STEP_STARTED, stepName: 'choose' },
      { type: EventType.STEP_FINISHED, stepName: 'choose' },
      { type: EventType.TEXT_MESSAGE_START, messageId: 'm', role: 'assistant' },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'm', delta: 'Words ' },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'm', delta: 'for work' },
      { type: EventType.TEXT_MESSAGE_END, messageId: 'm' },
      { type: EventType.STATE_SNAPSHOT, snapshot: STATE },
      { type: EventType.RUN_FINISHED, threadId: 't', runId: 'r' },
    );

    expect(turn).toEqual({
      status: 'done',
      step: null,
      text: 'Words for work',
      found: [],
      calls: [],
      state: STATE,
    });
  });

  it('shows the step under way until it finishes', () => {
    const researching = replay({ type: EventType.STEP_STARTED, stepName: 'research' });
    const between = applyTurnEvent(researching, {
      type: EventType.STEP_FINISHED,
      stepName: 'research',
    } as BaseEvent);

    expect(researching.step).toBe('research');
    expect(between.step).toBeNull();
  });

  it('draws nothing for a heartbeat', () => {
    const turn = replay({ type: EventType.CUSTOM, name: 'heartbeat', value: null });

    expect(turn).toEqual(startingTurn);
  });

  it('turns a run error into a reply problem', () => {
    const busy = replay({ type: EventType.RUN_ERROR, message: 'Busy', code: 'busy' });
    const broken = replay({ type: EventType.RUN_ERROR, message: 'B', code: 'unusable_answer' });
    const late = replay({ type: EventType.RUN_ERROR, message: 'Late', code: 'timeout' });
    const unknown = replay({ type: EventType.RUN_ERROR, message: 'Odd', code: 'something-new' });

    expect([busy.status, busy.problem]).toEqual(['error', 'busy']);
    expect(broken.problem).toBe('unusable_answer');
    expect(late.problem).toBe('timeout');
    expect(unknown.problem).toBe('failed');
  });
});
