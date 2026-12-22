import { Injectable, computed, inject, signal } from '@angular/core';
import { timeout } from 'rxjs';
import { currentLocale } from '../../i18n';
import { Look, LookTurn } from '../api/types';
import { ReplyProblem, canRetry, describeProblem } from '../chat/chat-session';
import { config } from '../config';
import { PacksApi } from '../core/packs-api';
import { LookStore } from './look-store';

export interface LookMessage {
  id: number;
  role: LookTurn['role'];
  status: 'pending' | 'done' | 'error';
  text: string;
  problem?: ReplyProblem;
  resetsAt?: Date;
}

/** How many earlier messages go with a request, so "a bit darker" knows what it refers to. */
const HISTORY = 6;
export const MIN_LOOK_LENGTH = 2;

/**
 * A short conversation about the site's look. Every answer is applied at once, so the site itself is
 * the preview; Undo walks back through the looks of this conversation, Default returns to the site's own.
 * It lives as long as the page, so hiding the settings panel neither stops a request nor forgets anything.
 */
@Injectable({ providedIn: 'root' })
export class LookSession {
  private readonly api = inject(PacksApi);
  private readonly store = inject(LookStore);
  private nextId = 1;
  /** The looks before each change, newest last. */
  private readonly previous = signal<(Look | null)[]>([]);

  readonly messages = signal<LookMessage[]>([]);
  readonly busy = computed(() => this.messages().some((message) => message.status === 'pending'));
  /** The failed answer that Retry can ask for again: the latest message, while nothing else runs. */
  readonly retryable = computed(() => {
    const last = this.messages().at(-1);
    return last?.role === 'designer' && last.status === 'error' && canRetry(last.problem)
      ? last
      : null;
  });
  readonly canUndo = computed(() => this.previous().length > 0);
  readonly custom = computed(() => this.store.look() !== null);

  send(text: string): boolean {
    const clean = text.trim();
    if (clean.length < MIN_LOOK_LENGTH || this.busy()) {
      return false;
    }
    const history: LookTurn[] = this.messages()
      .filter((message) => message.status === 'done')
      .slice(-HISTORY)
      .map(({ role, text }) => ({ role, text }));
    const replyId = this.nextId + 1;
    this.messages.update((messages) => [
      ...messages,
      { id: this.nextId, role: 'user', status: 'done', text: clean },
      { id: replyId, role: 'designer', status: 'pending', text: '' },
    ]);
    this.nextId += 2;

    this.api
      .look({ text: clean, current: this.store.look(), history, locale: currentLocale() })
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (reply) => {
          // No look means the designer asked a question: the look shown stays, and Undo has nothing new.
          if (reply.look) {
            this.change(reply.look);
          }
          this.finish(replyId, { status: 'done', text: reply.message });
        },
        error: (error: unknown) =>
          this.finish(replyId, { status: 'error', ...describeProblem(error) }),
      });
    return true;
  }

  /** Sends the message of a failed answer again, in place of the failed pair. */
  retry(id: number): boolean {
    const messages = this.messages();
    const question = messages.at(-2);
    if (this.retryable()?.id !== id || question?.role !== 'user') {
      return false;
    }
    this.messages.set(messages.slice(0, -2));
    if (!this.send(question.text)) {
      this.messages.set(messages);
      return false;
    }
    return true;
  }

  undo(): void {
    const previous = this.previous();
    if (previous.length) {
      this.store.set(previous[previous.length - 1]);
      this.previous.set(previous.slice(0, -1));
    }
  }

  /** Back to the site's own look; Undo can still bring the last one back. */
  useDefault(): void {
    if (this.custom()) {
      this.change(null);
    }
  }

  private change(look: Look | null): void {
    this.previous.update((previous) => [...previous, this.store.look()]);
    this.store.set(look);
  }

  private finish(id: number, patch: Partial<LookMessage>): void {
    this.messages.update((messages) =>
      messages.map((message) => (message.id === id ? { ...message, ...patch } : message)),
    );
  }
}
