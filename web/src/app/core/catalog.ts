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
  /** The locale of its voices (`ru-RU`), for reading words aloud. */
  speechLocale?: string;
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

  /** The language's name in the interface language, from the browser (Intl), so no name is written in the code. */
  name(code: string, capitalized = false): string {
    const fallback = this.language(code)?.englishName ?? code;
    if (!code) {
      return fallback;
    }
    try {
      const names = new Intl.DisplayNames([document.documentElement.lang || 'en'], {
        type: 'language',
      });
      const name = names.of(code) ?? fallback;
      return capitalized ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : name;
    } catch {
      return fallback;
    }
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
