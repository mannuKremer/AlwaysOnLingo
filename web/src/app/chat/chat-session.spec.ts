import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { SuggestResponse } from '../api/types';
import { Auth } from '../core/auth';
import { PacksApi } from '../core/packs-api';
import { SettingsStore } from '../core/settings';
import { AssistantMessage, ChatSession } from './chat-session';

const session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });

const response: SuggestResponse = { words: [], from_catalog: 0, generated: 0, model: 'fake' };

function setup(suggest: PacksApi['suggest']): ChatSession {
  localStorage.clear();
  session.set({ user: { id: 'user-1' } });
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PacksApi, useValue: { suggest } },
      { provide: Auth, useValue: { session } },
    ],
  });
  TestBed.inject(SettingsStore).settings.set({ target: 'ru', helper: 'he', level: 1 });
  return TestBed.inject(ChatSession);
}

function lastReply(session: ChatSession): AssistantMessage {
  return session.messages().at(-1) as AssistantMessage;
}

describe('ChatSession', () => {
  it('sends the text with the settings and stores the words', () => {
    const suggest = vi.fn(() => of(response));
    const session = setup(suggest);

    expect(session.send('  I need a doctor  ')).toBe(true);

    expect(suggest).toHaveBeenCalledWith({
      text: 'I need a doctor',
      target: 'ru',
      helper: 'he',
      level: 1,
      count: 10,
      locale: 'en',
    });
    expect(session.messages().map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(lastReply(session)).toMatchObject({
      status: 'done',
      result: response,
      track: { target: 'ru', helper: 'he' },
    });
  });

  it('ignores text that is too short and a message while one is pending', () => {
    const suggest = vi.fn(() => NEVER);
    const session = setup(suggest);

    expect(session.send('hi')).toBe(false);
    expect(session.send('first message')).toBe(true);
    expect(session.send('second message')).toBe(false);
    expect(suggest).toHaveBeenCalledTimes(1);
  });

  it('names the problem when the service fails', () => {
    const cases: [number, string][] = [
      [0, 'unreachable'],
      [503, 'busy'],
      [422, 'invalid'],
      [500, 'failed'],
    ];
    for (const [status, problem] of cases) {
      TestBed.resetTestingModule();
      const session = setup(() => throwError(() => new HttpErrorResponse({ status })));
      session.send('renting an apartment');
      expect(lastReply(session)).toMatchObject({ status: 'error', problem });
    }
  });

  it('tells when the daily quota renews', () => {
    vi.useFakeTimers({ now: new Date('2026-11-01T21:00:00Z') });
    const headers = new HttpHeaders({ 'Retry-After': '10799' });
    const session = setup(() => throwError(() => new HttpErrorResponse({ status: 429, headers })));

    session.send('ordering at a cafe');

    expect(lastReply(session)).toMatchObject({
      status: 'error',
      problem: 'quota',
      resetsAt: new Date('2026-11-02T00:00:00Z'),
    });
    vi.useRealTimers();
  });

  it('forgets the conversation when the user signs out or changes', () => {
    const chat = setup(() => of(response));
    TestBed.tick();
    chat.send('a job interview');
    expect(chat.messages()).toHaveLength(2);

    session.set({ user: { id: 'user-1' } });
    TestBed.tick();
    expect(chat.messages()).toHaveLength(2);

    session.set(null);
    TestBed.tick();
    expect(chat.messages()).toEqual([]);

    chat.send('a job interview');
    session.set({ user: { id: 'user-2' } });
    TestBed.tick();
    expect(chat.messages()).toEqual([]);
  });

  it('stops a pending request and drops the answer that comes later', () => {
    const answer = new Subject<SuggestResponse>();
    const session = setup(() => answer);

    session.send('a job interview');
    session.stop();
    answer.next(response);

    expect(lastReply(session).status).toBe('stopped');
    expect(session.busy()).toBe(false);
  });
});
