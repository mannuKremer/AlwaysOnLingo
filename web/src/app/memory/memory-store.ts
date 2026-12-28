import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, Subscription, catchError, firstValueFrom, map, of, timeout } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MemoryResponse, RememberedWord } from '../api/types';
import { ChatSession } from '../chat/chat-session';
import { config } from '../config';
import { PacksApi } from '../core/packs-api';

export type MemoryLoadState = 'loading' | 'ready' | 'failed';

/** The known words of one language. */
export interface KnownWordsGroup {
  target: string;
  words: RememberedWord[];
}

/** The words by language; each keeps its order (newest first). */
export function groupByLanguage(words: RememberedWord[]): KnownWordsGroup[] {
  const groups = new Map<string, RememberedWord[]>();
  for (const word of words) {
    groups.set(word.target, [...(groups.get(word.target) ?? []), word]);
  }
  return [...groups].map(([target, words]) => ({ target, words }));
}

/**
 * What the chat remembers about the user (GET /memory), for the Memory section of Site settings, which
 * provides it: it lives while the section is open, so it always starts from what the service has now.
 * Its actions answer whether they worked.
 */
@Injectable()
export class MemoryStore {
  private readonly api = inject(PacksApi);
  private loading?: Subscription;
  /** The last change sent: the next one waits for it, so no click is lost and none overtakes another. */
  private last: Promise<unknown> = Promise.resolve();

  readonly memory = signal<MemoryResponse | null>(null);
  readonly state = signal<MemoryLoadState>('loading');
  readonly failed = signal(false);

  readonly groups = computed(() => groupByLanguage(this.memory()?.known_words ?? []));
  /** Off for everybody and nothing to delete: then there is nothing to show at all. */
  readonly hidden = computed(() => {
    const memory = this.memory();
    return !!memory && !memory.available && !memory.known_words.length;
  });

  constructor() {
    // The settings stay open beside the chat: a reply that remembers, or its Undo, shows here at once.
    const session = inject(ChatSession);
    effect(() => {
      session.memoryChanges();
      untracked(() => this.load());
    });
  }

  /** Asks the service; what is on screen stays until the answer comes. */
  load(): void {
    if (!this.memory()) this.state.set('loading');
    this.loading?.unsubscribe();
    this.loading = this.api
      .memory()
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (memory) => {
          this.memory.set(memory);
          this.state.set('ready');
        },
        error: () => {
          if (!this.memory()) this.state.set('failed');
        },
      });
  }

  /** Shows the new position at once, and goes back when the service refuses. */
  async setEnabled(enabled: boolean): Promise<boolean> {
    const before = this.memory();
    this.change((memory) => ({ ...memory, enabled }));
    const worked = await this.act(this.api.setMemoryEnabled(enabled));
    if (!worked && before) {
      this.change((memory) => ({ ...memory, enabled: before.enabled }));
      this.load(); // after several quick clicks, only the service knows the position
    }
    return worked;
  }

  async forget(word: RememberedWord): Promise<boolean> {
    const gone = this.api.deleteKnownWord(word.id).pipe(
      // Already gone, by Undo or in another tab: what the user wanted.
      catchError((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 404) return of(undefined);
        throw error;
      }),
    );
    const worked = await this.act(gone);
    if (worked) {
      this.change((memory) => ({
        ...memory,
        known_words: memory.known_words.filter((known) => known.id !== word.id),
      }));
    }
    return worked;
  }

  async forgetEverything(): Promise<boolean> {
    const worked = await this.act(this.api.deleteMemory());
    if (worked) this.change((memory) => ({ ...memory, known_words: [] }));
    return worked;
  }

  private change(update: (memory: MemoryResponse) => MemoryResponse): void {
    this.memory.update((memory) => memory && update(memory));
  }

  private act(request: Observable<unknown>): Promise<boolean> {
    const turn = this.last.then(() => this.sendChange(request));
    this.last = turn;
    return turn;
  }

  /** Sends a change. An answer that was on its way may be older than it, so it is asked for again after. */
  private async sendChange(request: Observable<unknown>): Promise<boolean> {
    const interrupted = this.loading?.closed === false;
    this.loading?.unsubscribe();
    this.failed.set(false);
    const worked = await firstValueFrom(
      request.pipe(
        timeout(config.requestTimeoutMs),
        map(() => true),
        catchError(() => of(false)),
      ),
    );
    this.failed.set(!worked);
    if (interrupted || this.loading?.closed === false) this.load();
    return worked;
  }
}
