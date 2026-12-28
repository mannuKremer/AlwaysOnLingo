import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Subject, defer, of, throwError } from 'rxjs';
import { MemoryResponse, RememberedWord } from '../api/types';
import { ChatSession } from '../chat/chat-session';
import { PacksApi } from '../core/packs-api';
import { MemoryStore, groupByLanguage } from './memory-store';

const known = (id: string, target = 'ru'): RememberedWord => ({
  id,
  target,
  word: id,
  created_at: '2026-12-28T10:00:00Z',
});
const memoryOf = (...known_words: RememberedWord[]): MemoryResponse => ({
  available: true,
  enabled: true,
  known_words,
});

const memoryChanges = signal(0);

function setup(api: Partial<Record<keyof PacksApi, unknown>>): MemoryStore {
  TestBed.configureTestingModule({
    providers: [
      MemoryStore,
      { provide: PacksApi, useValue: api },
      { provide: ChatSession, useValue: { memoryChanges } },
    ],
  });
  const store = TestBed.inject(MemoryStore);
  TestBed.tick(); // runs the effect that loads
  return store;
}

const words = (store: MemoryStore) => store.memory()?.known_words.map((word) => word.word);
const refuse = (status: number) => () => throwError(() => new HttpErrorResponse({ status }));

describe('MemoryStore', () => {
  it('groups the words by language and keeps their order', () => {
    const groups = groupByLanguage([known('a'), known('b', 'it'), known('c')]);
    expect(groups.map((group) => [group.target, group.words.map((word) => word.id)])).toEqual([
      ['ru', ['a', 'c']],
      ['it', ['b']],
    ]);
  });

  it('loads when it opens, and again when the chat changed the memory', () => {
    const memory = vi.fn(() => of(memoryOf(known('a'))));
    const store = setup({ memory });
    expect(store.state()).toBe('ready');
    memory.mockReturnValue(of(memoryOf(known('b'), known('a'))));
    memoryChanges.update((changes) => changes + 1);
    TestBed.tick();
    expect(words(store)).toEqual(['b', 'a']);
  });

  it('says when it could not load, but keeps what it already shows', () => {
    const memory = vi.fn(refuse(500));
    const store = setup({ memory });
    expect(store.state()).toBe('failed');
    memory.mockImplementation(() => of(memoryOf(known('a'))) as never);
    store.load();
    memory.mockImplementation(refuse(500));
    store.load();
    expect([store.state(), words(store)]).toEqual(['ready', ['a']]);
  });

  it('forgets one word, also when it is already gone', async () => {
    const deleteKnownWord = vi.fn(() => of(undefined));
    const store = setup({ memory: () => of(memoryOf(known('a'), known('b'))), deleteKnownWord });
    expect(await store.forget(known('a'))).toBe(true);
    deleteKnownWord.mockImplementation(refuse(404) as never);
    expect(await store.forget(known('b'))).toBe(true);
    expect(words(store)).toEqual([]);
  });

  it('keeps the word when the service refuses, and says so', async () => {
    const store = setup({
      memory: () => of(memoryOf(known('a'))),
      deleteKnownWord: refuse(500),
      deleteMemory: refuse(500),
    });
    expect(await store.forget(known('a'))).toBe(false);
    expect(await store.forgetEverything()).toBe(false);
    expect([store.failed(), words(store)]).toEqual([true, ['a']]);
  });

  it('sends quick clicks one after another, and loses none', async () => {
    const deleting = new Subject<void>();
    // As with HttpClient, a request goes out when it is subscribed to, not when it is made.
    const sent = vi.fn(() => of(memoryOf()));
    const store = setup({
      memory: () => of(memoryOf(known('a'))),
      deleteKnownWord: () => deleting,
      setMemoryEnabled: () => defer(sent),
    });
    const first = store.forget(known('a'));
    const second = store.setEnabled(false);
    await Promise.resolve();
    expect(sent).not.toHaveBeenCalled();
    deleting.next();
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(sent).toHaveBeenCalledOnce();
    expect([store.memory()?.enabled, words(store)]).toEqual([false, []]);
  });

  it('turns the switch at once and puts it back when refused', async () => {
    const answer = new Subject<MemoryResponse>();
    const store = setup({ memory: () => of(memoryOf()), setMemoryEnabled: () => answer });
    const turning = store.setEnabled(false);
    expect(store.memory()?.enabled).toBe(false);
    await Promise.resolve();
    answer.error(new HttpErrorResponse({ status: 500 }));
    expect(await turning).toBe(false);
    expect(store.memory()?.enabled).toBe(true);
  });

  it('asks again after a change that crossed a refresh', async () => {
    const memory = vi.fn(() => of(memoryOf(known('a'), known('b'))));
    const store = setup({ memory, deleteKnownWord: () => of(undefined) });
    memory.mockReturnValue(NEVER as never);
    store.load(); // its answer would still hold the deleted word
    memory.mockReturnValue(of(memoryOf(known('b'))));
    await store.forget(known('a'));
    expect(memory).toHaveBeenCalledTimes(3);
    expect(words(store)).toEqual(['b']);
  });

  it('hides itself only when it is off for everybody and empty', () => {
    const store = setup({ memory: () => of({ ...memoryOf(), available: false }) });
    expect(store.hidden()).toBe(true);
    store.memory.set({ ...memoryOf(known('a')), available: false });
    expect(store.hidden()).toBe(false);
  });
});
