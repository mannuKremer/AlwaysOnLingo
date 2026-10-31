import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { MeResponse, SuggestRequest, SuggestResponse } from '../api/types';
import { config } from '../config';

/** The packs service. The only place that knows its paths. */
@Injectable({ providedIn: 'root' })
export class PacksApi {
  private readonly http = inject(HttpClient);

  /** Who the service sees: 401 when not signed in, 403 when not invited. Not counted in the quota. */
  me(): Observable<MeResponse> {
    return this.http.get<MeResponse>(`${config.apiBaseUrl}/me`);
  }

  suggest(request: SuggestRequest): Observable<SuggestResponse> {
    return this.http.post<SuggestResponse>(`${config.apiBaseUrl}/suggest`, request);
  }
}
