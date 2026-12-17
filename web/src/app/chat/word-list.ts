import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SuggestedWord } from '../api/types';
import { Catalog, Track } from '../core/catalog';
import { Speech } from '../core/speech';
import { SaveState } from './chat-session';
import { LevelLabelPipe } from './level-label.pipe';

/** The conversation's current list, in its own panel: one compact row per word, the latest changes marked. */
@Component({
  selector: 'app-word-list',
  imports: [LevelLabelPipe, RouterLink],
  host: { class: 'flex min-h-0 flex-col' },
  templateUrl: './word-list.html',
})
export class WordList {
  private readonly catalog = inject(Catalog);
  protected readonly speech = inject(Speech);

  readonly words = input.required<SuggestedWord[]>();
  readonly track = input.required<Track>();
  /** Words the latest reply added (marked as new) and removed (shown faded at the end). */
  readonly added = input<string[]>([]);
  readonly removed = input<string[]>([]);
  /** Whether the list is in My lists, and as it is now; Save copies it there. */
  readonly saveState = input<SaveState>('unsaved');
  readonly saving = input(false);
  readonly saveFailed = input(false);
  /** False while a reply is on its way: its words would come too late for the save. */
  readonly canSave = input(true);
  readonly save = output<void>();

  protected readonly steps = [1, 2, 3];
  protected readonly fromCatalog = computed(
    () => this.words().filter((word) => word.verified).length,
  );
  protected readonly isNew = computed(() => {
    const added = new Set(this.added());
    // On the first turn everything is new: marking it all would mark nothing.
    return added.size < this.words().length ? added : new Set<string>();
  });
  protected readonly targetDirection = computed(() => this.catalog.direction(this.track().target));
  protected readonly helperDirection = computed(() => this.catalog.direction(this.track().helper));
  /** No button at all when the browser has no voice for the target language. */
  protected readonly canListen = computed(() => this.speech.canSpeak(this.track().target));

  protected listen(word: string): void {
    this.speech.speak(word, this.track().target);
  }
}
