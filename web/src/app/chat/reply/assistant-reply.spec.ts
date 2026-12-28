import { describe, expect, it } from 'vitest';
import { replyMood } from './assistant-reply';
import { AssistantMessage, ReplyProblem } from '../chat-session';

const reply = (fields: Partial<AssistantMessage>): AssistantMessage => ({
  id: 1,
  role: 'assistant',
  status: 'done',
  ...fields,
});

describe('replyMood', () => {
  it('is happy when the reply added words', () => {
    expect(replyMood(reply({ added: ['кофе'], removed: ['чай'] }))).toBe('happy');
  });

  it('is curious when the reply changed nothing, which is a question back', () => {
    expect(replyMood(reply({ text: 'What is the situation?' }))).toBe('curious');
    expect(replyMood(reply({ added: [], removed: [] }))).toBe('curious');
  });

  it('stays neutral when the reply explains that the words are known', () => {
    expect(replyMood(reply({ added: [], removed: [], alreadyKnown: ['table'] }))).toBe('neutral');
  });

  it('stays neutral when the reply only remembered something', () => {
    const remembered = { known_words: [], forgotten: ['кофе'] };
    expect(replyMood(reply({ added: [], removed: [], remembered }))).toBe('neutral');
  });

  it('stays neutral when the reply only removed words', () => {
    expect(replyMood(reply({ removed: ['кофе'] }))).toBe('neutral');
  });

  it('naps when the service is down, busy or out of quota', () => {
    const problems: ReplyProblem[] = [
      'unreachable',
      'busy',
      'unusable_answer',
      'timeout',
      'quota',
      'failed',
    ];
    for (const problem of problems) {
      expect(replyMood(reply({ status: 'error', problem }))).toBe('sleepy');
    }
  });

  it('is curious when the service could not read the request', () => {
    expect(replyMood(reply({ status: 'error', problem: 'invalid' }))).toBe('curious');
  });

  it('listens while waiting and after a stop', () => {
    expect(replyMood(reply({ status: 'pending' }))).toBe('neutral');
    expect(replyMood(reply({ status: 'stopped' }))).toBe('neutral');
  });
});
