import { Directive, ElementRef, OnInit, inject, input, signal } from '@angular/core';

/** How far one arrow key press moves the handle, in pixels. */
export const KEYBOARD_STEP = 24;

/** The limits of a drag, read from the two panes beside the handle when it starts. */
export interface ResizeBounds {
  /** The resized pane's width when the drag started. */
  start: number;
  /** Its own minimum width (CSS `min-width`). */
  min: number;
  /** The most it may take: both panes together less the other pane's minimum, and at most `max`. */
  max: number;
}

/**
 * The resized pane's new width after the pointer moved `delta` pixels to the right.
 * `grows` is +1 when moving towards the end of the line makes the pane wider (the pane is before the
 * handle in a left to right page) and -1 when it makes it narrower; in a right to left page the same
 * move goes towards the start, so the sign flips.
 */
export function resizedWidth(bounds: ResizeBounds, delta: number, grows: 1 | -1): number {
  const width = bounds.start + delta * grows;
  return Math.round(Math.min(Math.max(width, bounds.min), Math.max(bounds.min, bounds.max)));
}

/**
 * A handle between two panes side by side, dragged with the mouse or a finger, or moved with the arrow
 * keys, Home and End once focused. It resizes the pane on one side of it (`resize`), and the other pane
 * takes the rest. The width is kept in the browser under `storageKey`; a double click forgets it and
 * gives the pane back the width its own CSS gives it.
 *
 * Its limits come from the panes' CSS: the resized pane never goes below its `min-width`, and never
 * takes so much that the other pane would go below its own. The resized pane should be `flex-shrink`able,
 * so a narrower window still fits.
 */
@Directive({
  selector: '[appResizeHandle]',
  host: {
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'vertical',
    '[attr.aria-valuenow]': 'width()',
    class:
      'relative z-10 w-px shrink-0 cursor-col-resize touch-none bg-line transition-colors outline-none ' +
      "before:absolute before:inset-y-0 before:-inset-x-1.5 before:content-[''] " +
      'hover:bg-edge focus-visible:w-0.5 focus-visible:bg-ink data-dragging:w-0.5 data-dragging:bg-ink',
    '[attr.data-dragging]': "dragging() ? '' : null",
    '(pointerdown)': 'onPointerDown($event)',
    '(pointermove)': 'onPointerMove($event)',
    '(pointerup)': 'onPointerEnd($event)',
    '(pointercancel)': 'onPointerEnd($event)',
    '(keydown)': 'onKeydown($event)',
    '(dblclick)': 'reset()',
    '(focus)': 'onFocus()',
  },
})
export class ResizeHandle implements OnInit {
  /** Which pane this handle resizes: the one before it in the markup or the one after it. */
  readonly resize = input.required<'previous' | 'next'>();
  /** Where the width is kept in the browser between visits. */
  readonly storageKey = input.required<string>();
  /** An upper limit in pixels, beyond what the other pane's minimum allows. */
  readonly max = input(Infinity);

  /** The resized pane's width in pixels, as shown to screen readers; null until it is measured. */
  protected readonly width = signal<number | null>(null);
  protected readonly dragging = signal(false);

  private readonly handle = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private drag: { x: number; bounds: ResizeBounds } | null = null;

  ngOnInit(): void {
    const saved = readWidth(this.storageKey());
    if (saved !== null) {
      this.apply(saved);
    }
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    this.handle.setPointerCapture(event.pointerId);
    this.drag = { x: event.clientX, bounds: this.bounds() };
    this.dragging.set(true);
    // No text selection and the same cursor everywhere while the pointer moves over the panes.
    document.documentElement.style.cursor = 'col-resize';
    document.documentElement.style.userSelect = 'none';
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.drag) {
      this.apply(resizedWidth(this.drag.bounds, event.clientX - this.drag.x, this.grows()));
    }
  }

  protected onPointerEnd(event: PointerEvent): void {
    if (!this.drag) {
      return;
    }
    this.drag = null;
    this.dragging.set(false);
    this.handle.releasePointerCapture(event.pointerId);
    document.documentElement.style.cursor = '';
    document.documentElement.style.userSelect = '';
    this.save();
  }

  /** Arrows move the handle the way they point, whatever the page's direction; Home and End make the pane as narrow and as wide as it goes. */
  protected onKeydown(event: KeyboardEvent): void {
    const bounds = this.bounds();
    const widths: Record<string, () => number> = {
      ArrowLeft: () => resizedWidth(bounds, -KEYBOARD_STEP, this.grows()),
      ArrowRight: () => resizedWidth(bounds, KEYBOARD_STEP, this.grows()),
      Home: () => bounds.min,
      End: () => resizedWidth(bounds, Infinity, 1),
    };
    const width = widths[event.key];
    if (!width) {
      return;
    }
    event.preventDefault();
    this.apply(width());
    this.save();
  }

  /** Screen readers hear the width as soon as the handle is focused. */
  protected onFocus(): void {
    this.width.set(Math.round(this.pane().getBoundingClientRect().width));
  }

  /** Forgets the width: the pane goes back to its own CSS. */
  protected reset(): void {
    this.pane().style.flex = '';
    this.width.set(null);
    try {
      localStorage.removeItem(this.storageKey());
    } catch {
      // Nothing was kept, then.
    }
  }

  private pane(): HTMLElement {
    const pane =
      this.resize() === 'previous'
        ? this.handle.previousElementSibling
        : this.handle.nextElementSibling;
    if (!(pane instanceof HTMLElement)) {
      throw new Error('A resize handle needs a pane on the side it resizes');
    }
    return pane;
  }

  private other(): HTMLElement | null {
    const other =
      this.resize() === 'previous'
        ? this.handle.nextElementSibling
        : this.handle.previousElementSibling;
    return other instanceof HTMLElement ? other : null;
  }

  private bounds(): ResizeBounds {
    const pane = this.pane();
    const other = this.other();
    const start = pane.getBoundingClientRect().width;
    const together = start + (other?.getBoundingClientRect().width ?? 0);
    return {
      start,
      min: minWidth(pane),
      max: Math.min(this.max(), other ? together - minWidth(other) : Infinity),
    };
  }

  /** +1 when moving right widens the pane, -1 when it narrows it. */
  private grows(): 1 | -1 {
    const before = this.resize() === 'previous';
    const rtl = getComputedStyle(this.handle).direction === 'rtl';
    // In a right to left page the pane before the handle is on its right.
    return before !== rtl ? 1 : -1;
  }

  /** Neither grows nor takes more than the width, but may shrink when the window is narrower. */
  private apply(width: number): void {
    this.pane().style.flex = `0 1 ${width}px`;
    this.width.set(width);
  }

  private save(): void {
    const width = this.width();
    if (width === null) {
      return;
    }
    try {
      localStorage.setItem(this.storageKey(), String(width));
    } catch {
      // Then it lasts only for this visit.
    }
  }
}

function minWidth(element: HTMLElement): number {
  return parseFloat(getComputedStyle(element).minWidth) || 0;
}

function readWidth(key: string): number | null {
  try {
    const width = Number(localStorage.getItem(key));
    return width > 0 ? width : null;
  } catch {
    return null;
  }
}
