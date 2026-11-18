import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription, TimeoutError, timeout } from 'rxjs';
import { currentLocale } from '../../i18n';
import { SuggestResponse } from '../api/types';
import { config } from '../config';
import { Auth } from '../core/auth';
import { Track } from '../core/catalog';
import { PacksApi } from '../core/packs-api';
import { SettingsStore } from '../core/settings';

export type ReplyProblem = 'unreachable' | 'busy' | 'invalid' | 'quota' | 'timeout' | 'failed';

export interface UserMessage {
  id: number;
  role: 'user';
  text: string;
}

export interface AssistantMessage {
  id: number;
  role: 'assistant';
  status: 'pending' | 'done' | 'stopped' | 'error';
  /** The track the words were asked in, so a later settings change does not relabel them. */
  track: Track;
  result?: SuggestResponse;
  problem?: ReplyProblem;
  /** When the daily quota renews, for a 'quota' problem. */
  resetsAt?: Date;
}

export type ChatMessage = UserMessage | AssistantMessage;

export const MIN_MESSAGE_LENGTH = 3;

/**
 * The current conversation. For now every message is one request to POST /suggest;
 * the next step replaces it with a chat endpoint that streams events and remembers the conversation.
 */
@Injectable({ providedIn: 'root' })
export class ChatSession {
  private readonly api = inject(PacksApi);
  private readonly settingsStore = inject(SettingsStore);
  private request?: Subscription;
  private nextId = 1;
  private userId?: string;

  readonly messages = signal<ChatMessage[]>([]);
  readonly busy = computed(() =>
    this.messages().some((message) => message.role === 'assistant' && message.status === 'pending'),
  );

  constructor() {
    // A conversation belongs to one user: any sign out or switch of account clears it,
    // whether the user chose it or the service refused the session.
    const auth = inject(Auth);
    effect(() => {
      const userId = auth.session()?.user.id;
      if (userId !== this.userId) {
        this.userId = userId;
        untracked(() => this.reset());
      }
    });
  }

  send(text: string): boolean {
    const clean = text.trim();
    const { target, helper, level } = this.settingsStore.settings();
    if (clean.length < MIN_MESSAGE_LENGTH || this.busy() || !target || !helper) {
      return false;
    }

    const replyId = this.nextId + 1;
    this.messages.update((messages) => [
      ...messages,
      { id: this.nextId, role: 'user', text: clean },
      { id: replyId, role: 'assistant', status: 'pending', track: { target, helper } },
    ]);
    this.nextId += 2;

    this.request = this.api
      .suggest({
        text: clean,
        target,
        helper,
        level,
        count: config.wordsPerRequest,
        locale: currentLocale(),
      })
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (result) => this.finish(replyId, { status: 'done', result }),
        error: (error: unknown) =>
          this.finish(replyId, { status: 'error', ...describeProblem(error) }),
      });
    return true;
  }

  /** Cancels the request in flight; the browser drops the HTTP call. */
  stop(): void {
    this.request?.unsubscribe();
    this.messages.update((messages) =>
      messages.map((message) =>
        message.role === 'assistant' && message.status === 'pending'
          ? { ...message, status: 'stopped' }
          : message,
      ),
    );
  }

  reset(): void {
    this.stop();
    this.messages.set([]);
  }

  private finish(id: number, patch: Partial<AssistantMessage>): void {
    this.messages.update((messages) =>
      messages.map((message) =>
        message.id === id && message.role === 'assistant' ? { ...message, ...patch } : message,
      ),
    );
  }
}

/** What went wrong, in the words of the reply. 401 and 403 also change the page (authInterceptor). */
export function describeProblem(error: unknown): Pick<AssistantMessage, 'problem' | 'resetsAt'> {
  if (error instanceof TimeoutError) {
    return { problem: 'timeout' };
  }
  if (!(error instanceof HttpErrorResponse)) {
    return { problem: 'failed' };
  }
  switch (error.status) {
    case 0:
    case 502:
    case 504:
      return { problem: 'unreachable' };
    case 503:
      return { problem: 'busy' };
    case 422:
      return { problem: 'invalid' };
    case 429: {
      // Seconds until the next midnight UTC, rounded down by the service: round up to the minute,
      // so the user reads 02:00, not 01:59.
      const seconds = Number(error.headers.get('Retry-After'));
      const minute = 60_000;
      const resetsAt =
        Number.isFinite(seconds) && seconds > 0
          ? new Date(Math.ceil((Date.now() + seconds * 1000) / minute) * minute)
          : undefined;
      return { problem: 'quota', resetsAt };
    }
    default:
      return { problem: 'failed' };
  }
}
