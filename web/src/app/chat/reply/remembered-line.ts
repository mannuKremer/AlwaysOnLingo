import { Component, ElementRef, computed, input, output, viewChild } from '@angular/core';
import { Remembered } from '../../api/types';
import { UndoState } from '../chat-session';

/**
 * What a reply changed in the user's long term memory, in one quiet line under it: words now
 * remembered as known, with Undo, and words that are not any more.
 */
@Component({
  selector: 'app-remembered-line',
  templateUrl: './remembered-line.html',
})
export class RememberedLine {
  readonly remembered = input.required<Remembered>();
  readonly undoState = input<UndoState>();
  readonly undo = output();
  private readonly line = viewChild<ElementRef<HTMLElement>>('line');

  protected readonly known = computed(() =>
    this.remembered()
      .known_words.map(({ word }) => word)
      .join(', '),
  );
  protected readonly forgotten = computed(() => this.remembered().forgotten.join(', '));

  protected askUndo(): void {
    // The button leaves once it worked: the focus moves to the line first, so a keyboard user stays here.
    this.line()?.nativeElement.focus();
    this.undo.emit();
  }
}
