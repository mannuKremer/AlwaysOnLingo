import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SuggestedWord } from '../../api/types';
import { Catalog, Track } from '../../core/catalog';
import { Speech } from '../../core/speech';
import { SaveState } from '../chat-session';
import { LevelLabelPipe } from '../level-label.pipe';

/** A row of the list: the heading of a situation, or a word in it. */
type ListRow = { kind: 'group'; name: string } | { kind: 'word'; word: SuggestedWord };

/** The pause between two words landing, shortened for a long reply so the whole cascade stays short. */
const LANDING_STEP_MS = 90;
const LANDING_TOTAL_MS = 1200;
/** Placeholder rows while a reply is on its way: a fuller list on the first turn, a hint below the words after. */
const SKELETONS_FIRST_TURN = 5;
const SKELETONS_LATER_TURN = 3;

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
  /** Words that arrived together, at the end of the latest reply: they land one after the other. */
  readonly landing = input<string[]>([]);
  /** Whether the list is in My lists, and as it is now; Save copies it there. */
  readonly saveState = input<SaveState>('unsaved');
  readonly saving = input(false);
  readonly saveFailed = input(false);
  /** False while a reply is on its way: its words would come too late for the save. */
  readonly canSave = input(true);
  /** True while a reply is on its way: placeholder rows show where its words will land. */
  readonly pending = input(false);
  readonly save = output<void>();

  protected readonly steps = [1, 2, 3];
  protected readonly skeletons = computed(() =>
    this.pending()
      ? Array.from(
          { length: this.words().length ? SKELETONS_LATER_TURN : SKELETONS_FIRST_TURN },
          (_, index) => index,
        )
      : [],
  );
  /**
   * The list by situation: each group under its heading, the groups in the order they first came,
   * the words of a group in list order. Words with no situation (from before groups) come last,
   * with no heading.
   */
  protected readonly rows = computed<ListRow[]>(() => {
    const groups = new Map<string, SuggestedWord[]>();
    const loose: SuggestedWord[] = [];
    for (const word of this.words()) {
      if (word.group) {
        groups.set(word.group, [...(groups.get(word.group) ?? []), word]);
      } else {
        loose.push(word);
      }
    }
    return [
      ...[...groups].flatMap(([name, words]): ListRow[] => [
        { kind: 'group', name },
        ...words.map((word): ListRow => ({ kind: 'word', word })),
      ]),
      ...loose.map((word): ListRow => ({ kind: 'word', word })),
    ];
  });
  /**
   * When each landing word lands, in milliseconds after the list draws it: one after the other in
   * list order, so twenty words that came at once arrive as a short cascade. Words streamed in one
   * by one need no delay: they land as they come.
   */
  protected readonly landingDelay = computed(() => {
    const landing = new Set(this.landing());
    // In the order they are drawn, so the cascade runs down the screen.
    const arriving = this.rows()
      .flatMap((row) => (row.kind === 'word' ? [row.word] : []))
      .filter((word) => landing.has(word.word));
    const step = Math.min(LANDING_STEP_MS, LANDING_TOTAL_MS / Math.max(arriving.length, 1));
    return new Map(arriving.map((word, rank) => [word.word, Math.round(rank * step)]));
  });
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
