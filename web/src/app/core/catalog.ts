import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { config } from '../config';

/** A language as the published catalog describes it. */
export interface Language {
  code: string;
  nativeName: string;
  englishName: string;
  isRightToLeft: boolean;
}

export interface Track {
  target: string;
  helper: string;
}

interface Manifest {
  version: number;
  path: string;
}

interface CatalogInfo {
  languages: Language[];
  defaultTrack: Track | null;
}

/**
 * What the web app needs from the published catalog: its languages and the default track.
 * Read from the CDN, like the iPhone app, so no language is ever written in the code.
 */
@Injectable({ providedIn: 'root' })
export class Catalog {
  private readonly http = inject(HttpClient);

  private readonly info = toSignal(this.load(), {
    initialValue: { languages: [], defaultTrack: null } as CatalogInfo,
  });

  readonly languages = computed(() => this.info().languages);
  readonly defaultTrack = computed(() => this.info().defaultTrack);

  language(code: string): Language | undefined {
    return this.languages().find((language) => language.code === code);
  }

  /** The direction of a language from the catalog data; 'auto' while it is unknown. */
  direction(code: string): 'ltr' | 'rtl' | 'auto' {
    const language = this.language(code);
    if (!language) {
      return 'auto';
    }
    return language.isRightToLeft ? 'rtl' : 'ltr';
  }

  name(code: string): string {
    return this.language(code)?.englishName ?? code;
  }

  private load(): Observable<CatalogInfo> {
    return this.http.get<Manifest>(`${config.catalogBaseUrl}manifest.json`).pipe(
      switchMap((manifest) =>
        this.http.get<{ languages?: Language[]; defaultTrack?: Track }>(
          `${config.catalogBaseUrl}${manifest.path}`,
        ),
      ),
      map((file) => ({ languages: file.languages ?? [], defaultTrack: file.defaultTrack ?? null })),
      catchError(() => of({ languages: [], defaultTrack: null })),
    );
  }
}
