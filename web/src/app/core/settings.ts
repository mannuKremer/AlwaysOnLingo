import { Injectable, effect, inject, signal } from '@angular/core';
import { Level } from '../api/types';
import { Catalog } from './catalog';

/** What the user picked, like Settings on the iPhone. Sent with every message. */
export interface Settings {
  target: string;
  helper: string;
  /** Null means every level. */
  level: Level | null;
}

const STORAGE_KEY = 'settings';
const EMPTY: Settings = { target: '', helper: '', level: null };

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly catalog = inject(Catalog);

  readonly settings = signal<Settings>(readStored());

  constructor() {
    // Before the user picks anything, start from the catalog's default track.
    effect(() => {
      const fallback = this.catalog.defaultTrack();
      const current = this.settings();
      if (fallback && (!current.target || !current.helper)) {
        this.settings.set({ ...current, ...fallback });
      }
    });
    effect(() => writeStored(this.settings()));
  }

  /** Picking the language that is already on the other side swaps the two, as on the iPhone. */
  update(patch: Partial<Settings>): void {
    this.settings.update((current) => {
      const next = { ...current, ...patch };
      if (patch.target && patch.target === current.helper) {
        next.helper = current.target;
      }
      if (patch.helper && patch.helper === current.target) {
        next.target = current.helper;
      }
      return next;
    });
  }
}

function readStored(): Settings {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as Partial<Settings> | null;
    return { ...EMPTY, ...stored };
  } catch {
    return EMPTY;
  }
}

function writeStored(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Settings then last only for this visit.
  }
}
