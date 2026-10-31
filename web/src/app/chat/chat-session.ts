import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subscription, TimeoutError, timeout } from 'rxjs';
import { SuggestResponse } from '../api/types';
import { config } from '../config';
import { Track } from '../core/catalog';
import { PacksApi } from '../core/packs-api';
import { SettingsStore } from '../core/settings';

export type ReplyProblem = 'unreachable' | 'busy' | 'invalid' | 'timeout' | 'failed';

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

  readonly messages = signal<ChatMessage[]>([]);
  readonly busy = computed(() =>
    this.messages().some((message) => message.role === 'assistant' && message.status === 'pending'),
  );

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
      .suggest({ text: clean, target, helper, level, count: config.wordsPerRequest })
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (result) => this.finish(replyId, { status: 'done', result }),
        error: (error: unknown) => {
          let problem: ReplyProblem = 'failed';
          if (error instanceof TimeoutError) {
            problem = 'timeout';
          } else if (error instanceof HttpErrorResponse) {
            problem =
              error.status === 0 || error.status === 502 || error.status === 504
                ? 'unreachable'
                : error.status === 503
                  ? 'busy'
                  : error.status === 422
                    ? 'invalid'
                    : 'failed';
          }
          this.finish(replyId, { status: 'error', problem });
        },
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
