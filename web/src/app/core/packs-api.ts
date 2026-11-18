import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  LookRequest,
  LookResponse,
  MeResponse,
  SuggestRequest,
  SuggestResponse,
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
}
