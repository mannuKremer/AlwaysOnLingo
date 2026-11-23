import { Component, computed, input, signal } from '@angular/core';

export type BadgerMood = 'neutral' | 'happy' | 'curious' | 'sleepy';

interface Face {
  /** Open eyes with pupils, or closed eyes drawn as arcs. */
  open: boolean;
  /** Where the pupils look, from the middle of each eye. */
  dx: number;
  dy: number;
  arcs: string;
  mouth: string;
  zzz: boolean;
}

const FACES: Record<BadgerMood, Face> = {
  neutral: { open: true, dx: 1, dy: 1, arcs: '', mouth: 'M53 100 Q60 105 67 100', zzz: false },
  happy: {
    open: false,
    dx: 0,
    dy: 0,
    arcs: 'M37 78 Q45 69 53 78 M67 78 Q75 69 83 78',
    mouth: 'M51 98 Q60 108 69 98',
    zzz: false,
  },
  curious: {
    open: true,
    dx: 3,
    dy: -3,
    arcs: '',
    mouth: 'M57 101 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0',
    zzz: false,
  },
  sleepy: {
    open: false,
    dx: 0,
    dy: 0,
    arcs: 'M37 76 Q45 81 53 76 M67 76 Q75 81 83 76',
    mouth: 'M55 101 Q60 103 65 101',
    zzz: true,
  },
};

/**
 * The honey badger: the product's character, a head drawn in SVG with one of four moods. Decoration only,
 * with one small joy: a tap makes it hop and smile, and a heart floats up.
 */
@Component({
  selector: 'app-badger',
  templateUrl: './badger.html',
  host: {
    class: 'inline-block shrink-0 cursor-pointer leading-none',
    'aria-hidden': 'true',
    '[class.badger-boop]': 'booped()',
    '(click)': 'boop()',
  },
})
export class Badger {
  readonly mood = input<BadgerMood>('neutral');
  /** The width and height in pixels. */
  readonly size = input(36);

  protected readonly booped = signal(false);
  protected readonly face = computed(() => FACES[this.booped() ? 'happy' : this.mood()]);
  private timer?: ReturnType<typeof setTimeout>;

  protected boop(): void {
    clearTimeout(this.timer);
    // Off and on again, so a second tap restarts the hop.
    this.booped.set(false);
    this.timer = setTimeout(() => {
      this.booped.set(true);
      this.timer = setTimeout(() => this.booped.set(false), 900);
    }, 20);
  }
}
