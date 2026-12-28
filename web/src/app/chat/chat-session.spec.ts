import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BaseEvent, EventType } from '@ag-ui/client';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { ChatRunState, ConversationResponse, SuggestedWord } from '../api/types';
import { Auth } from '../core/auth';
import { ChatRuns } from '../core/chat-runs';
import { PacksApi } from '../core/packs-api';
import { SettingsStore } from '../core/settings';
import { AssistantMessage, ChatSession } from './chat-session';

const session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });

const office: SuggestedWord = {
  word: 'офис',
  translation: 'משרד',
  transliteration: 'ofis',
  level: 2,
  reason: 'work',
  concept_id: 'office',
  verified: true,
};

/** A finished turn: the state it ends with, and its reply. */
const response: ChatRunState & { message: string } = {
  conversation_id: 'c-1',
  title: 'A new job',
  message: 'Words for work',
  words: [office],
  added: ['офис'],
  removed: [],
  already_known: [],
  model: 'fake',
};

type Api = Partial<Record<keyof PacksApi, unknown>>;
type Runs = Partial<Record<keyof ChatRuns, unknown>>;

/** A turn as the service streams it: a step, the reply, then the conversation's state. */
function turnOf({ message, ...state }: typeof response) {
  return of(
    { type: EventType.RUN_STARTED, threadId: 't', runId: 'r' },
    { type: EventType.STEP_STARTED, stepName: 'choose' },
    { type: EventType.STEP_FINISHED, stepName: 'choose' },
    { type: EventType.TEXT_MESSAGE_START, messageId: 'm', role: 'assistant' },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'm', delta: message },
    { type: EventType.TEXT_MESSAGE_END, messageId: 'm' },
    { type: EventType.STATE_SNAPSHOT, snapshot: state },
    { type: EventType.RUN_FINISHED, threadId: 't', runId: 'r' },
  ) as unknown as ReturnType<ChatRuns['start']>;
}

function setup(api: Api, runs: Runs = {}): ChatSession {
  localStorage.clear();
  session.set({ user: { id: 'user-1' } });
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      // The history column asks for the list after sign in and after every turn.
      { provide: PacksApi, useValue: { conversations: () => of([]), ...api } },
      { provide: ChatRuns, useValue: runs },
      { provide: Auth, useValue: { session } },
    ],
  });
  TestBed.inject(SettingsStore).settings.set({ target: 'ru', helper: 'he', level: 1 });
  const chat = TestBed.inject(ChatSession);
  // Let the effects take their first look (the signed in user, the settings), as when the app starts.
  TestBed.tick();
  return chat;
}

function lastReply(session: ChatSession): AssistantMessage {
  return session.messages().at(-1) as AssistantMessage;
}

describe('ChatSession', () => {
  it('starts a conversation with the first message and moves to its address', () => {
    const start = vi.fn(() => turnOf(response));
    const chat = setup({}, { start });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(chat.send('  a new job in Moscow  ')).toBe(true);

    expect(start).toHaveBeenCalledWith(
      'a new job in Moscow',
      { target: 'ru', helper: 'he', level: 1, locale: 'en' },
      expect.any(String),
    );
    expect(chat.conversationId()).toBe('c-1');
    expect(chat.title()).toBe('A new job');
    expect(chat.track()).toEqual({ target: 'ru', helper: 'he' });
    expect(chat.words()).toEqual([office]);
    expect(lastReply(chat)).toMatchObject({
      status: 'done',
      text: 'Words for work',
      added: ['офис'],
    });
    expect(chat.lastAdded()).toEqual(['офис']);
    expect(navigate).toHaveBeenCalledWith(['/conversations', 'c-1']);
  });

  it('sends later messages to the same conversation, without the languages', () => {
    const send = vi.fn(() => turnOf({ ...response, words: [], added: [], removed: ['офис'] }));
    const chat = setup({}, { start: () => turnOf(response), send });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a new job');
    chat.send('I know офис');

    expect(send).toHaveBeenCalledWith(
      'c-1',
      'I know офис',
      { level: 1, locale: 'en' },
      expect.any(String),
    );
    expect(chat.words()).toEqual([]);
    expect(lastReply(chat).removed).toEqual(['офис']);
  });

  describe('what a reply remembered', () => {
    const known = (id: string, word: string) => ({
      id,
      word,
      target: 'ru',
      created_at: '2026-12-28',
    });
    const remembered = { known_words: [known('k-1', 'кофе'), known('k-2', 'чай')], forgotten: [] };
    const replied = (deleteKnownWord: unknown): ChatSession => {
      const chat = setup({ deleteKnownWord }, { start: () => turnOf({ ...response, remembered }) });
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      chat.send('I know кофе and чай');
      return chat;
    };
    const undo = (chat: ChatSession) => chat.undoRemembered(lastReply(chat).id);

    it('comes with the reply, and Undo deletes every word once', () => {
      const deleteKnownWord = vi.fn(() => of(undefined));
      const chat = replied(deleteKnownWord);
      expect(lastReply(chat).remembered).toEqual(remembered);

      undo(chat);
      undo(chat);
      expect(deleteKnownWord.mock.calls).toEqual([['k-1'], ['k-2']]);
      expect(lastReply(chat).undoRemembered).toBe('done');
    });

    it('is undone also when a word is already gone', () => {
      const chat = replied(() => throwError(() => new HttpErrorResponse({ status: 404 })));
      undo(chat);
      expect(lastReply(chat).undoRemembered).toBe('done');
    });

    it('says when Undo failed, and lets the user try again', () => {
      let works = false;
      const chat = replied(() =>
        works ? of(undefined) : throwError(() => new HttpErrorResponse({ status: 500 })),
      );
      undo(chat);
      expect(lastReply(chat).undoRemembered).toBe('failed');
      works = true;
      undo(chat);
      expect(lastReply(chat).undoRemembered).toBe('done');
    });

    it('waits for the service, and a second click does nothing meanwhile', () => {
      const deleteKnownWord = vi.fn(() => NEVER);
      const chat = replied(deleteKnownWord);
      undo(chat);
      undo(chat);
      expect(lastReply(chat).undoRemembered).toBe('running');
      expect(deleteKnownWord).toHaveBeenCalledTimes(2); // one for each word
    });
  });

  it('refreshes the list of conversations after every turn', () => {
    const conversations = vi.fn(() => of([]));
    const chat = setup(
      { conversations },
      { start: () => turnOf(response), send: () => turnOf(response) },
    );
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const before = conversations.mock.calls.length; // once after sign in

    chat.send('a new job');
    chat.send('more');

    expect(conversations.mock.calls.length - before).toBe(2);
  });

  it('ignores an empty message and a message while one is pending', () => {
    const start = vi.fn(() => NEVER);
    const chat = setup({}, { start });

    expect(chat.send('   ')).toBe(false);
    expect(chat.send('first message')).toBe(true);
    expect(chat.send('second message')).toBe(false);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('draws a saved conversation and takes its languages', () => {
    const saved: ConversationResponse = {
      id: 'c-9',
      title: 'A cafe in Rome',
      target: 'it',
      helper: 'en',
      messages: [
        {
          role: 'user',
          text: 'a cafe in Rome',
          added: [],
          removed: [],
          already_known: [],
          comparisons: [],
        },
        {
          role: 'assistant',
          text: 'Words for a cafe',
          added: ['caffè'],
          removed: [],
          already_known: ['tè'],
          comparisons: [],
        },
      ],
      words: [{ ...office, word: 'caffè', translation: 'coffee' }],
      known: [],
    };
    const chat = setup({ conversation: vi.fn(() => of(saved)) });

    chat.load('c-9');

    expect(chat.conversationId()).toBe('c-9');
    expect(chat.title()).toBe('A cafe in Rome');
    expect(chat.messages().map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(lastReply(chat)).toMatchObject({ status: 'done', added: ['caffè'] });
    expect(chat.words().map((word) => word.word)).toEqual(['caffè']);
    expect(TestBed.inject(SettingsStore).settings()).toMatchObject({ target: 'it', helper: 'en' });
    TestBed.tick();
    expect(chat.conversationId()).toBe('c-9'); // the settings now match: nothing was reset
  });

  it('says when a conversation is not found', () => {
    const chat = setup({
      conversation: () => throwError(() => new HttpErrorResponse({ status: 404 })),
    });
    chat.load('someone-else');
    expect(chat.loadState()).toBe('missing');
  });

  it('starts a new conversation when the languages change', () => {
    const chat = setup({}, { start: () => turnOf(response) });
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const home = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    chat.send('a new job');
    TestBed.tick();

    TestBed.inject(SettingsStore).update({ level: 2 });
    TestBed.tick();
    expect(chat.conversationId()).toBe('c-1'); // the level may change

    TestBed.inject(SettingsStore).update({ target: 'it' });
    TestBed.tick();
    expect(chat.conversationId()).toBeNull();
    expect(home).toHaveBeenCalledWith('/chat');
  });

  it('names the problem when the service fails', () => {
    const cases: [number, unknown, string][] = [
      [0, null, 'unreachable'],
      [503, null, 'busy'],
      [503, { detail: 'x', problem: 'unusable_answer' }, 'unusable_answer'],
      [503, { detail: 'x', problem: 'failed' }, 'failed'],
      [503, { detail: 'x', problem: 'timeout' }, 'timeout'],
      [503, { detail: 'x', problem: 'something-new' }, 'busy'],
      [409, null, 'busy'],
      [422, null, 'invalid'],
      [500, null, 'failed'],
    ];
    for (const [status, body, problem] of cases) {
      TestBed.resetTestingModule();
      const session = setup(
        {},
        { start: () => throwError(() => new HttpErrorResponse({ status, error: body })) },
      );
      session.send('renting an apartment');
      expect(lastReply(session)).toMatchObject({ status: 'error', problem });
    }
  });

  it('tells which step the pending reply is on', () => {
    const events = new Subject<BaseEvent>();
    const chat = setup({}, { start: () => events });

    chat.send('a song about rain');
    expect(lastReply(chat).step).toBeUndefined();
    events.next({ type: EventType.STEP_STARTED, stepName: 'research' } as BaseEvent);
    expect(lastReply(chat)).toMatchObject({ status: 'pending', step: 'research' });
    events.next({ type: EventType.STEP_STARTED, stepName: 'choose' } as BaseEvent);
    expect(lastReply(chat).step).toBe('choose');
  });

  it('shows the words found while pending, and puts the list back when stopped', () => {
    const events = new Subject<BaseEvent>();
    const chat = setup({}, { start: () => events, stop: vi.fn() });

    chat.send('a new job');
    events.next({ type: EventType.CUSTOM, name: 'word_found', value: office } as BaseEvent);

    expect(chat.words()).toEqual([office]);
    expect(chat.track()).toEqual({ target: 'ru', helper: 'he' });
    expect(chat.lastAdded()).toEqual(['офис']);
    expect(chat.landing()).toEqual([]);

    chat.stop();
    expect(chat.words()).toEqual([]);
    expect(chat.track()).toBeNull();
  });

  it('shows the components the reply asked for, the ones the page knows', () => {
    const comparison = {
      words: [
        { word: 'чашка', translation: 'כוס' },
        { word: 'кружка', translation: 'ספל' },
      ],
      difference: 'A mug is bigger',
    };
    const call = (id: string, name: string, args: object) => [
      { type: EventType.TOOL_CALL_START, toolCallId: id, toolCallName: name },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: id, delta: JSON.stringify(args) },
      { type: EventType.TOOL_CALL_END, toolCallId: id },
    ];
    const events = new Subject<BaseEvent>();
    const chat = setup({}, { start: () => events });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a cafe');
    for (const event of [
      ...call('c1', 'show_comparison', comparison),
      ...call('c2', 'show_something_new', {}),
    ]) {
      events.next(event as BaseEvent);
    }
    turnOf(response).subscribe((event) => events.next(event as BaseEvent));

    expect(lastReply(chat).components).toEqual([{ name: 'show_comparison', props: comparison }]);
  });

  it('lands at the end only the words that were not found before', () => {
    const desk: SuggestedWord = { ...office, word: 'стол', concept_id: 'desk' };
    const events = new Subject<BaseEvent>();
    const chat = setup({}, { start: () => events });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a new job');
    events.next({ type: EventType.CUSTOM, name: 'word_found', value: office } as BaseEvent);
    turnOf({ ...response, words: [office, desk], added: ['офис', 'стол'] }).subscribe((event) =>
      events.next(event as BaseEvent),
    );

    expect(chat.words()).toEqual([office, desk]);
    expect(lastReply(chat)).toMatchObject({ status: 'done', found: ['офис'] });
    expect(chat.landing()).toEqual(['стол']);
  });

  it('names the problem when the turn fails after it started', () => {
    const failed = of(
      { type: EventType.RUN_STARTED, threadId: 't', runId: 'r' },
      { type: EventType.RUN_ERROR, message: 'Busy', code: 'busy' },
    ) as unknown as ReturnType<ChatRuns['start']>;
    const session = setup({}, { start: () => failed });

    session.send('renting an apartment');

    expect(lastReply(session)).toMatchObject({ status: 'error', problem: 'busy' });
    expect(session.conversationId()).toBeNull();
  });

  it('sends the text of a failed reply again, in place of the failed pair', () => {
    const failed = of(
      { type: EventType.RUN_STARTED, threadId: 't', runId: 'r' },
      { type: EventType.RUN_ERROR, message: 'Broken', code: 'unusable_answer' },
    ) as unknown as ReturnType<ChatRuns['start']>;
    const start = vi.fn().mockReturnValueOnce(failed).mockReturnValueOnce(turnOf(response));
    const chat = setup({}, { start });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a new job');
    const reply = lastReply(chat);
    expect(chat.retryable()?.id).toBe(reply.id);

    expect(chat.retry(reply.id)).toBe(true);

    expect(start).toHaveBeenCalledTimes(2);
    expect(start.mock.calls[1][0]).toBe('a new job');
    expect(chat.messages().map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(lastReply(chat)).toMatchObject({ status: 'done', text: 'Words for work' });
    expect(chat.retryable()).toBeNull();
  });

  it('offers no retry for the quota, a refused request, or an older reply', () => {
    const start = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 429 })))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 422 })));
    const chat = setup({}, { start });

    chat.send('a new job');
    expect(chat.retryable()).toBeNull();
    chat.send('a new job');
    expect(chat.retryable()).toBeNull();
    expect(chat.retry(lastReply(chat).id)).toBe(false);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('tells when the daily quota renews', () => {
    vi.useFakeTimers({ now: new Date('2026-11-01T21:00:00Z') });
    const headers = new HttpHeaders({ 'Retry-After': '10799' });
    const session = setup(
      {},
      { start: () => throwError(() => new HttpErrorResponse({ status: 429, headers })) },
    );

    session.send('ordering at a cafe');

    expect(lastReply(session)).toMatchObject({
      status: 'error',
      problem: 'quota',
      resetsAt: new Date('2026-11-02T00:00:00Z'),
    });
    vi.useRealTimers();
  });

  it('forgets the conversation when the user signs out or changes', () => {
    const chat = setup({}, { start: () => turnOf(response) });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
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

  it('stops a pending request in the service too, and drops the answer that comes later', () => {
    const answer = new Subject<BaseEvent>();
    const start = vi.fn(() => answer);
    const stop = vi.fn();
    const session = setup({}, { start, stop });

    session.send('a job interview');
    session.stop();
    answer.next({ type: EventType.RUN_FINISHED } as BaseEvent);

    const runId = (start.mock.calls[0] as unknown[])[2];
    expect(stop).toHaveBeenCalledExactlyOnceWith(runId);
    expect(lastReply(session).status).toBe('stopped');
    expect(session.busy()).toBe(false);

    // Nothing in flight: Stop has nothing to stop in the service.
    session.stop();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('saves the list, and a reply that changes the words asks to save again', () => {
    const saveList = vi.fn(() => of({ id: 'list-1' }));
    const send = vi.fn(() =>
      turnOf({ ...response, message: 'Nothing new', added: [], removed: [] }),
    );
    const chat = setup({ saveList }, { start: () => turnOf(response), send });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a new job');
    expect(chat.saveState()).toBe('unsaved');
    chat.save();
    expect(saveList).toHaveBeenCalledWith('c-1');
    expect(chat.saveState()).toBe('saved');

    // A reply that changed nothing keeps the copy current; one that changed the words does not.
    chat.send('hello');
    expect(chat.saveState()).toBe('saved');
    send.mockReturnValue(turnOf({ ...response, added: ['стол'], removed: [] }));
    chat.send('more words');
    expect(chat.saveState()).toBe('changed');
  });

  it('says when saving failed, and forgets the saved list with the conversation', () => {
    const chat = setup({
      conversation: () =>
        of<ConversationResponse>({
          id: 'c-1',
          title: 'A new job',
          target: 'ru',
          helper: 'he',
          messages: [],
          words: [office],
          known: [],
          saved_list: { id: 'list-1', up_to_date: false },
        }),
      saveList: () => throwError(() => new HttpErrorResponse({ status: 503 })),
    });
    chat.load('c-1');
    expect(chat.saveState()).toBe('changed');

    chat.save();
    expect(chat.saveFailed()).toBe(true);
    expect(chat.saving()).toBe(false);

    chat.reset();
    expect(chat.saveState()).toBe('unsaved');
    expect(chat.saveFailed()).toBe(false);
  });
});
