import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ConversationResponse,
  ConversationSummary,
  ListResponse,
  ListSummary,
  LookRequest,
  LookResponse,
  MemoryResponse,
  MeResponse,
  SuggestRequest,
  SuggestResponse,
  TranscriptionLanguages,
  TranscriptionResponse,
  UpdateListRequest,
} from '../api/types';
import { config } from '../config';

/** Marks a request whose 401 and 403 the caller handles itself, so authInterceptor leaves them alone. */
export const ANSWERED_BY_CALLER = new HttpContextToken<boolean>(() => false);

/** The packs service. The only place that knows its paths. */
@Injectable({ providedIn: 'root' })
export class PacksApi {
  private readonly http = inject(HttpClient);

  /** Who the service sees: 401 when not signed in, 403 when not invited. Not counted in the quota. */
  me(): Observable<MeResponse> {
    // The guards decide the screen from its answer (Auth.checkAccess).
    return this.http.get<MeResponse>(`${config.apiBaseUrl}/me`, {
      context: new HttpContext().set(ANSWERED_BY_CALLER, true),
    });
  }

  suggest(request: SuggestRequest): Observable<SuggestResponse> {
    return this.http.post<SuggestResponse>(`${config.apiBaseUrl}/suggest`, request);
  }

  /** A look for the site from what the user wrote; counted in the same daily quota. */
  look(request: LookRequest): Observable<LookResponse> {
    return this.http.post<LookResponse>(`${config.apiBaseUrl}/look`, request);
  }

  /**
   * What was said in a recording; empty when nothing was heard. Counted in the same daily quota,
   * unless it failed or nothing was heard. The service does not keep the recording.
   */
  transcribe(
    recording: Blob,
    languages: TranscriptionLanguages,
  ): Observable<TranscriptionResponse> {
    const form = new FormData();
    form.append('audio', recording, 'recording');
    for (const [name, value] of Object.entries(languages)) {
      form.append(name, value);
    }
    // The browser writes the Content-Type itself, with the boundary between the parts.
    return this.http.post<TranscriptionResponse>(`${config.apiBaseUrl}/transcriptions`, form);
  }

  /** The whole conversation, to draw it again; not counted in the quota. */
  conversation(id: string): Observable<ConversationResponse> {
    return this.http.get<ConversationResponse>(
      `${config.apiBaseUrl}/conversations/${encodeURIComponent(id)}`,
    );
  }

  /** This user's conversations, the last one used first; not counted in the quota. */
  conversations(): Observable<ConversationSummary[]> {
    return this.http.get<ConversationSummary[]>(`${config.apiBaseUrl}/conversations`);
  }

  /** A new title, 1 to 80 characters; the model never renames the conversation afterwards. */
  renameConversation(id: string, title: string): Observable<ConversationSummary> {
    return this.http.patch<ConversationSummary>(
      `${config.apiBaseUrl}/conversations/${encodeURIComponent(id)}`,
      { title },
    );
  }

  /** Deletes the conversation for good, with everything the service kept of it. */
  deleteConversation(id: string): Observable<void> {
    return this.http.delete<void>(`${config.apiBaseUrl}/conversations/${encodeURIComponent(id)}`);
  }

  /** This user's saved lists, the last saved first; not counted in the quota. */
  lists(): Observable<ListSummary[]> {
    return this.http.get<ListSummary[]>(`${config.apiBaseUrl}/lists`);
  }

  /**
   * Saves the conversation's current list: a new list the first time, new words in the same list
   * afterwards. The service reads the words from the conversation itself, never from the browser.
   */
  saveList(conversationId: string): Observable<ListResponse> {
    return this.http.post<ListResponse>(`${config.apiBaseUrl}/lists`, {
      conversation_id: conversationId,
    });
  }

  /** A rename, or the Lock Screen: putting one list on it takes any other off. */
  updateList(id: string, change: UpdateListRequest): Observable<ListResponse> {
    return this.http.patch<ListResponse>(
      `${config.apiBaseUrl}/lists/${encodeURIComponent(id)}`,
      change,
    );
  }

  /** Deletes the list and its words; the conversation it came from stays. */
  deleteList(id: string): Observable<void> {
    return this.http.delete<void>(`${config.apiBaseUrl}/lists/${encodeURIComponent(id)}`);
  }

  /** What the chat remembers about this user across conversations, and their switch; not counted. */
  memory(): Observable<MemoryResponse> {
    return this.http.get<MemoryResponse>(`${config.apiBaseUrl}/memory`);
  }

  /** Off: nothing is used and nothing is added. What is there stays. */
  setMemoryEnabled(enabled: boolean): Observable<MemoryResponse> {
    return this.http.patch<MemoryResponse>(`${config.apiBaseUrl}/memory`, { enabled });
  }

  /** Forgets everything; the switch and the conversations stay. */
  deleteMemory(): Observable<void> {
    return this.http.delete<void>(`${config.apiBaseUrl}/memory`);
  }

  /** Forgets one word the user said they know, so new conversations may offer it again. */
  deleteKnownWord(id: string): Observable<void> {
    return this.http.delete<void>(
      `${config.apiBaseUrl}/memory/known-words/${encodeURIComponent(id)}`,
    );
  }
}
