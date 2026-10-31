import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { SuggestRequest, SuggestResponse } from '../api/types';
import { config } from '../config';

/** The packs service. The only place that knows its paths. */
@Injectable({ providedIn: 'root' })
export class PacksApi {
  private readonly http = inject(HttpClient);

  suggest(request: SuggestRequest): Observable<SuggestResponse> {
    return this.http.post<SuggestResponse>(`${config.apiBaseUrl}/suggest`, request);
  }
}
