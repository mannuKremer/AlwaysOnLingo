import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, timeout } from 'rxjs';
import { currentLocale } from '../../i18n';
import { ListSummary } from '../api/types';
import { Badger } from '../badger/badger';
import { ChatSession } from '../chat/chat-session';
import { config } from '../config';
import { PacksApi } from '../core/packs-api';

/** Loading My lists: asked once each time the page opens. */
export type ListsLoadState = 'loading' | 'ready' | 'failed';

/**
 * My lists: the lists the user saved from conversations (GET /lists), and which one is meant for the
 * Lock Screen. Each card puts its list on the Lock Screen, opens its conversation, or deletes it.
 */
@Component({
  selector: 'app-lists-page',
  imports: [Badger, RouterLink],
  host: { class: 'block h-full overflow-y-auto' },
  templateUrl: './lists-page.html',
})
export class ListsPage {
  private readonly api = inject(PacksApi);
  private readonly session = inject(ChatSession);
  private readonly dates = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium' });

  protected readonly lists = signal<ListSummary[]>([]);
  protected readonly state = signal<ListsLoadState>('loading');
  /** The card whose Delete was pressed once and waits for the confirmation. */
  protected readonly confirming = signal<string | null>(null);
  /** The card with a request in flight, so its buttons wait. */
  protected readonly working = signal<string | null>(null);
  /** An action that failed, on its card. */
  protected readonly failed = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.state.set('loading');
    this.api
      .lists()
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (lists) => {
          this.lists.set(lists);
          this.state.set('ready');
        },
        error: () => this.state.set('failed'),
      });
  }

  protected date(moment: string): string {
    return this.dates.format(new Date(moment));
  }

  protected newList(): void {
    this.session.reset();
  }

  /** Puts this list on the Lock Screen; the service takes any other off, and so does the page. */
  protected showOnLockScreen(list: ListSummary): void {
    this.act(list.id, this.api.updateList(list.id, { on_lock_screen: true }), () =>
      this.lists.update((lists) =>
        lists.map((other) => ({ ...other, on_lock_screen: other.id === list.id })),
      ),
    );
  }

  protected askToDelete(list: ListSummary): void {
    this.failed.set(null);
    this.confirming.set(list.id);
  }

  protected delete(list: ListSummary): void {
    this.act(list.id, this.api.deleteList(list.id), () => {
      this.lists.update((lists) => lists.filter((other) => other.id !== list.id));
      // The open conversation, if it is this one, no longer says Saved.
      if (this.session.savedList()?.id === list.id) {
        this.session.savedList.set(null);
      }
    });
  }

  private act(id: string, request: Observable<unknown>, done: () => void): void {
    this.working.set(id);
    this.failed.set(null);
    request.pipe(timeout(config.requestTimeoutMs)).subscribe({
      next: () => {
        done();
        this.working.set(null);
        this.confirming.set(null);
      },
      error: () => {
        this.failed.set(id);
        this.working.set(null);
      },
    });
  }
}
