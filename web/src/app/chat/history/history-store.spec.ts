import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ConversationSummary } from '../../api/types';
import { Auth } from '../../core/auth';
import { PacksApi } from '../../core/packs-api';
import {
  HistoryStore,
  conversationTitle,
  foldForSearch,
  groupConversations,
  groupKey,
  searchConversations,
} from './history-store';

function item(id: string, updatedAt: Date, title: string | null = id): ConversationSummary {
  return { id, title, target: 'ru', helper: 'he', updated_at: updatedAt.toISOString() };
}

// A Wednesday afternoon, local time.
const now = new Date(2026, 10, 25, 15, 30);
const at = (days: number, hour = 12) => new Date(2026, 10, 25 - days, hour);

describe('groupKey', () => {
  it('follows the local calendar, not the last 24 hours', () => {
    expect(groupKey(new Date(2026, 10, 25, 0, 5), now)).toBe('today');
    expect(groupKey(new Date(2026, 10, 24, 23, 55), now)).toBe('yesterday');
    expect(groupKey(at(1, 0), now)).toBe('yesterday');
    expect(groupKey(at(2), now)).toBe('week');
    expect(groupKey(at(7), now)).toBe('week');
    expect(groupKey(at(8), now)).toBe('older');
  });
});

describe('groupConversations', () => {
  it('keeps the order and leaves out empty groups', () => {
    const groups = groupConversations(
      [item('a', at(0)), item('b', at(0, 9)), item('c', at(3)), item('d', at(40))],
      now,
    );
    expect(groups.map((group) => [group.key, group.items.map((i) => i.id)])).toEqual([
      ['today', ['a', 'b']],
      ['week', ['c']],
      ['older', ['d']],
    ]);
  });
});

describe('search', () => {
  const items = [
    item('1', at(0), 'Café in Rome'),
    item('2', at(0), 'Job interview'),
    item('3', at(0), 'Ко́фе и чай'),
  ];

  it('ignores case and accents', () => {
    expect(foldForSearch('Café')).toBe('cafe');
    expect(searchConversations(items, 'CAFE').map((i) => i.id)).toEqual(['1']);
    expect(searchConversations(items, 'кофе').map((i) => i.id)).toEqual(['3']);
  });

  it('shows everything for an empty query', () => {
    expect(searchConversations(items, '   ')).toHaveLength(3);
  });

  it('finds a conversation without a title by the date it shows', () => {
    const untitled = item('4', new Date(2026, 10, 25), null);
    expect(conversationTitle(untitled)).toMatch(/^Conversation from Nov 25, 2026$/);
    expect(searchConversations([untitled], 'nov 25')).toHaveLength(1);
  });
});

describe('HistoryStore', () => {
  const session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });

  function setup(api: Partial<Record<keyof PacksApi, unknown>>): HistoryStore {
    localStorage.clear();
    session.set({ user: { id: 'user-1' } });
    TestBed.configureTestingModule({
      providers: [
        { provide: PacksApi, useValue: api },
        { provide: Auth, useValue: { session } },
      ],
    });
    const store = TestBed.inject(HistoryStore);
    TestBed.tick();
    return store;
  }

  it('loads the list after sign in and forgets it after sign out', () => {
    const store = setup({ conversations: () => of([item('a', at(0))]) });
    expect(store.items().map((i) => i.id)).toEqual(['a']);

    session.set(null);
    TestBed.tick();
    expect(store.items()).toEqual([]);
  });

  it('renames and deletes in place', () => {
    const store = setup({
      conversations: () => of([item('a', at(0)), item('b', at(1))]),
      renameConversation: (id: string, title: string) => of({ ...item(id, at(0)), title }),
      deleteConversation: () => of(null),
    });

    store.rename('b', 'My trip').subscribe();
    expect(store.items().find((i) => i.id === 'b')?.title).toBe('My trip');

    store.remove('a').subscribe();
    expect(store.items().map((i) => i.id)).toEqual(['b']);
  });

  it('keeps the list it has when a refresh fails', () => {
    let fail = false;
    const store = setup({
      conversations: () => (fail ? throwError(() => new Error('down')) : of([item('a', at(0))])),
    });
    fail = true;
    store.refresh();
    expect(store.items().map((i) => i.id)).toEqual(['a']);
    expect(store.loadState()).toBe('failed');
  });

  it('folds the column on a wide screen and opens the drawer on a phone', () => {
    const store = setup({ conversations: () => of([]) });
    store.toggle(true);
    expect(store.collapsed()).toBe(true);
    expect(store.drawerOpen()).toBe(false);
    store.toggle(false);
    expect(store.drawerOpen()).toBe(true);
  });
});
