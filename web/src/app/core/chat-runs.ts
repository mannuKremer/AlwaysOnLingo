import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { BaseEvent, HttpAgent } from '@ag-ui/client';
import { Observable, tap } from 'rxjs';
import { ChatMessageRequest, StartConversationRequest } from '../api/types';
import { config } from '../config';
import { Auth } from './auth';
import { followRefusal } from './auth-interceptor';

/** The settings of a turn, sent in the run's forwardedProps; the text goes as its user message. */
type StartSettings = Omit<StartConversationRequest, 'text'>;
type TurnSettings = Omit<ChatMessageRequest, 'text'>;

/**
 * Chat turns as AG-UI runs: each call streams the turn's events, from RUN_STARTED to RUN_FINISHED
 * or RUN_ERROR. The only place that knows the runs' paths, like PacksApi for the other calls.
 *
 * HttpAgent calls fetch itself, not HttpClient, so the interceptor never sees these requests: the
 * token and the service's refusals (401, 403) are handled here instead. A refused run fails with an
 * HttpErrorResponse, the same error HttpClient gives, so the page describes both the same way.
 */
@Injectable({ providedIn: 'root' })
export class ChatRuns {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  /** Starts a conversation; its id arrives in the run's state snapshot. */
  start(text: string, settings: StartSettings): Observable<BaseEvent> {
    // A new conversation has no id yet: the thread is a placeholder the service only echoes back.
    return this.run(`${config.apiBaseUrl}/conversations/runs`, 'new', text, settings);
  }

  /** One more turn in a conversation of this user. */
  send(conversationId: string, text: string, settings: TurnSettings): Observable<BaseEvent> {
    const url = `${config.apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/runs`;
    return this.run(url, conversationId, text, settings);
  }

  private run(
    url: string,
    threadId: string,
    text: string,
    settings: object,
  ): Observable<BaseEvent> {
    const agent = new HttpAgent({ url, fetch: (address, init) => this.fetch(address, init) });
    return agent
      .run({
        threadId,
        runId: crypto.randomUUID(),
        messages: [{ id: crypto.randomUUID(), role: 'user', content: text }],
        tools: [],
        context: [],
        state: {},
        forwardedProps: settings,
      })
      .pipe(tap({ error: (error: unknown) => followRefusal(error, this.auth, this.router) }));
  }

  /** fetch with the user's token, failing like HttpClient when the service refuses. */
  private async fetch(url: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    const token = await this.auth.accessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch {
      // No answer at all (offline, the service down): status 0, as HttpClient reports it.
      throw new HttpErrorResponse({ status: 0, url });
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new HttpErrorResponse({
        status: response.status,
        url,
        error: body,
        headers: new HttpHeaders(Object.fromEntries(response.headers.entries())),
      });
    }
    return response;
  }
}
