import { Injectable, signal } from '@angular/core';
import { readLook, storeLook } from '../../look';
import { Look } from '../api/types';

/** The look of the site, kept in this browser. Null is the site's own look. */
@Injectable({ providedIn: 'root' })
export class LookStore {
  readonly look = signal<Look | null>(readLook());

  set(look: Look | null): void {
    storeLook(look);
    this.look.set(look);
  }
}
