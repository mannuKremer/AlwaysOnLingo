import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { ChatTurnResponse, ConversationResponse, SuggestedWord } from '../api/types';
import { Auth } from '../core/auth';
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

const response: ChatTurnResponse = {
  conversation_id: 'c-1',
  title: 'A new job',
  message: 'Words for work',
  words: [office],
  added: ['офис'],
  removed: [],
  model: 'fake',
};

type Api = Partial<Record<keyof PacksApi, unknown>>;

function setup(api: Api): ChatSession {
  localStorage.clear();
  session.set({ user: { id: 'user-1' } });
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      // The history column asks for the list after sign in and after every turn.
      { provide: PacksApi, useValue: { conversations: () => of([]), ...api } },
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
    const startConversation = vi.fn(() => of(response));
    const chat = setup({ startConversation });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(chat.send('  a new job in Moscow  ')).toBe(true);

    expect(startConversation).toHaveBeenCalledWith({
      text: 'a new job in Moscow',
      target: 'ru',
      helper: 'he',
      level: 1,
      locale: 'en',
    });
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
    const sendMessage = vi.fn(() => of({ ...response, words: [], added: [], removed: ['офис'] }));
    const chat = setup({ startConversation: () => of(response), sendMessage });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a new job');
    chat.send('I know офис');

    expect(sendMessage).toHaveBeenCalledWith('c-1', {
      text: 'I know офис',
      level: 1,
      locale: 'en',
    });
    expect(chat.words()).toEqual([]);
    expect(lastReply(chat).removed).toEqual(['офис']);
  });

  it('refreshes the list of conversations after every turn', () => {
    const conversations = vi.fn(() => of([]));
    const chat = setup({
      conversations,
      startConversation: () => of(response),
      sendMessage: () => of(response),
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const before = conversations.mock.calls.length; // once after sign in

    chat.send('a new job');
    chat.send('more');

    expect(conversations.mock.calls.length - before).toBe(2);
  });

  it('ignores an empty message and a message while one is pending', () => {
    const startConversation = vi.fn(() => NEVER);
    const chat = setup({ startConversation });

    expect(chat.send('   ')).toBe(false);
    expect(chat.send('first message')).toBe(true);
    expect(chat.send('second message')).toBe(false);
    expect(startConversation).toHaveBeenCalledTimes(1);
  });

  it('draws a saved conversation and takes its languages', () => {
    const saved: ConversationResponse = {
      id: 'c-9',
      title: 'A cafe in Rome',
      target: 'it',
      helper: 'en',
      messages: [
        { role: 'user', text: 'a cafe in Rome', added: [], removed: [] },
        { role: 'assistant', text: 'Words for a cafe', added: ['caffè'], removed: [] },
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
    const chat = setup({ startConversation: () => of(response) });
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
    const cases: [number, string][] = [
      [0, 'unreachable'],
      [503, 'busy'],
      [422, 'invalid'],
      [500, 'failed'],
    ];
    for (const [status, problem] of cases) {
      TestBed.resetTestingModule();
      const session = setup({
        startConversation: () => throwError(() => new HttpErrorResponse({ status })),
      });
      session.send('renting an apartment');
      expect(lastReply(session)).toMatchObject({ status: 'error', problem });
    }
  });

  it('tells when the daily quota renews', () => {
    vi.useFakeTimers({ now: new Date('2026-11-01T21:00:00Z') });
    const headers = new HttpHeaders({ 'Retry-After': '10799' });
    const session = setup({
      startConversation: () => throwError(() => new HttpErrorResponse({ status: 429, headers })),
    });

    session.send('ordering at a cafe');

    expect(lastReply(session)).toMatchObject({
      status: 'error',
      problem: 'quota',
      resetsAt: new Date('2026-11-02T00:00:00Z'),
    });
    vi.useRealTimers();
  });

  it('forgets the conversation when the user signs out or changes', () => {
    const chat = setup({ startConversation: () => of(response) });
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

  it('stops a pending request and drops the answer that comes later', () => {
    const answer = new Subject<ChatTurnResponse>();
    const session = setup({ startConversation: () => answer });

    session.send('a job interview');
    session.stop();
    answer.next(response);

    expect(lastReply(session).status).toBe('stopped');
    expect(session.busy()).toBe(false);
  });

  it('saves the list, and a reply that changes the words asks to save again', () => {
    const saveList = vi.fn(() => of({ id: 'list-1' }));
    const sendMessage = vi.fn(() =>
      of<ChatTurnResponse>({ ...response, message: 'Nothing new', added: [], removed: [] }),
    );
    const chat = setup({ startConversation: () => of(response), saveList, sendMessage });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    chat.send('a new job');
    expect(chat.saveState()).toBe('unsaved');
    chat.save();
    expect(saveList).toHaveBeenCalledWith('c-1');
    expect(chat.saveState()).toBe('saved');

    // A reply that changed nothing keeps the copy current; one that changed the words does not.
    chat.send('hello');
    expect(chat.saveState()).toBe('saved');
    sendMessage.mockReturnValue(of({ ...response, added: ['стол'], removed: [] }));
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
