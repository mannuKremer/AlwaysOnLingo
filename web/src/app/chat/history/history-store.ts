import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { currentLocale } from '../../../i18n';
import { ConversationSummary } from '../../api/types';
import { Auth } from '../../core/auth';
import { PacksApi } from '../../core/packs-api';

/** The date groups of the list, newest first. */
export type HistoryGroupKey = 'today' | 'yesterday' | 'week' | 'older';

export interface HistoryGroup {
  key: HistoryGroupKey;
  items: ConversationSummary[];
}

const GROUP_ORDER: HistoryGroupKey[] = ['today', 'yesterday', 'week', 'older'];
const COLLAPSED_KEY = 'history-collapsed';

/** Local midnight of a moment: the groups follow the user's calendar, not UTC. */
function startOfDay(moment: Date): number {
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
}

/** Which group a conversation belongs to, by the local day of its last turn. */
export function groupKey(updatedAt: Date, now: Date): HistoryGroupKey {
  const today = startOfDay(now);
  const day = startOfDay(updatedAt);
  if (day >= today) return 'today';
  // Not 24 hours: a day may last 23 or 25 hours when the clocks change.
  const yesterday = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  if (day >= yesterday) return 'yesterday';
  const weekAgo = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
  return day >= weekAgo ? 'week' : 'older';
}

/** The conversations in date groups, keeping their order (newest first); empty groups are left out. */
export function groupConversations(items: ConversationSummary[], now: Date): HistoryGroup[] {
  const groups = new Map<HistoryGroupKey, ConversationSummary[]>();
  for (const item of items) {
    const key = groupKey(new Date(item.updated_at), now);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return GROUP_ORDER.filter((key) => groups.has(key)).map((key) => ({
    key,
    items: groups.get(key)!,
  }));
}

/** Lower case and without accents or vowel marks, so "cafe" finds "Café" and "кофе" finds "ко́фе". */
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** The conversations whose title (as shown) contains the query, ignoring case and accents. */
export function searchConversations(
  items: ConversationSummary[],
  query: string,
): ConversationSummary[] {
  const folded = foldForSearch(query.trim());
  return folded
    ? items.filter((item) => foldForSearch(conversationTitle(item)).includes(folded))
    : items;
}

/** The title to show: the conversation's own, or the day it was last used, in the interface language. */
export function conversationTitle(item: Pick<ConversationSummary, 'title' | 'updated_at'>): string {
  if (item.title) {
    return item.title;
  }
  const date = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium' }).format(
    new Date(item.updated_at),
  );
  return $localize`:@@history.untitled:Conversation from ${date}:date:`;
}

/** Loading the list: once after sign in, then again after every turn. */
export type HistoryLoadState = 'idle' | 'loading' | 'failed';

/**
 * The user's past conversations, as the service lists them (GET /conversations), and the column that
 * shows them: open or collapsed on a wide screen, a drawer on a phone.
 */
@Injectable({ providedIn: 'root' })
export class HistoryStore {
  private readonly api = inject(PacksApi);
  private userId?: string;

  readonly items = signal<ConversationSummary[]>([]);
  readonly loadState = signal<HistoryLoadState>('idle');
  readonly query = signal('');
  /** On a wide screen: the column is folded away. Kept in the browser. */
  readonly collapsed = signal(readCollapsed());
  /** On a phone: the drawer is open. */
  readonly drawerOpen = signal(false);

  readonly groups = computed(() =>
    groupConversations(searchConversations(this.items(), this.query()), new Date()),
  );

  constructor() {
    // The list belongs to one user: load it after sign in, forget it after sign out.
    const auth = inject(Auth);
    effect(() => {
      const userId = auth.session()?.user.id;
      if (userId !== this.userId) {
        this.userId = userId;
        untracked(() => {
          this.items.set([]);
          this.query.set('');
          if (userId) this.refresh();
        });
      }
    });
    effect(() => writeCollapsed(this.collapsed()));
  }

  /** Asks the service again; the list on screen stays until the answer comes. */
  refresh(): void {
    if (!this.items().length) {
      this.loadState.set('loading');
    }
    this.api.conversations().subscribe({
      next: (items) => {
        this.items.set(items);
        this.loadState.set('idle');
      },
      // Keep what is shown; the column says so only when it has nothing at all.
      error: () => this.loadState.set('failed'),
    });
  }

  rename(id: string, title: string): Observable<ConversationSummary> {
    return this.api
      .renameConversation(id, title)
      .pipe(
        tap((renamed) =>
          this.items.update((items) =>
            items.map((item) => (item.id === id ? { ...item, title: renamed.title } : item)),
          ),
        ),
      );
  }

  remove(id: string): Observable<void> {
    return this.api.deleteConversation(id).pipe(
      tap(() => this.items.update((items) => items.filter((item) => item.id !== id))),
      map(() => undefined),
    );
  }

  /** The column's button: folds the column on a wide screen, opens the drawer on a phone. */
  toggle(wide: boolean): void {
    if (wide) {
      this.collapsed.update((collapsed) => !collapsed);
    } else {
      this.drawerOpen.update((open) => !open);
    }
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, String(collapsed));
  } catch {
    // Then it lasts only for this visit.
  }
}
