import { Component, computed, inject, input } from '@angular/core';
import { SuggestedWord } from '../api/types';
import { Catalog, Track } from '../core/catalog';
import { LevelLabelPipe } from './level-label.pipe';

/** One suggested word, read at a glance like the Lock Screen Card: the word large, the rest quiet. */
@Component({
  selector: 'app-word-card',
  imports: [LevelLabelPipe],
  host: { class: 'block' },
  templateUrl: './word-card.html',
})
export class WordCard {
  private readonly catalog = inject(Catalog);

  readonly word = input.required<SuggestedWord>();
  readonly track = input.required<Track>();

  protected readonly steps = [1, 2, 3];
  protected readonly targetDirection = computed(() => this.catalog.direction(this.track().target));
  protected readonly helperDirection = computed(() => this.catalog.direction(this.track().helper));
}
