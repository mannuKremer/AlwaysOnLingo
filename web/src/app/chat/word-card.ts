import { Component, computed, inject, input } from '@angular/core';
import { SuggestedWord } from '../api/types';
import { Catalog, Track } from '../core/catalog';
import { LevelLabelPipe } from './level-label.pipe';

/** One suggested word, read at a glance like the Lock Screen Card: the word large, the rest quiet. */
@Component({
  selector: 'app-word-card',
  imports: [LevelLabelPipe],
  host: { class: 'block' },
  template: `
    <article class="flex h-full flex-col rounded-3xl border border-line bg-surface p-5">
      <div class="flex items-center justify-between gap-3 text-xs font-medium">
        @if (word().verified) {
          <span
            class="flex items-center gap-1.5 text-mint"
            i18n-title="@@word_card.verified_title"
            title="This word is in the reviewed catalog"
          >
            <span class="size-2 rounded-full bg-mint"></span>
            <ng-container i18n="@@word_card.verified">Catalog</ng-container>
          </span>
        } @else {
          <span
            class="flex items-center gap-1.5 text-ember"
            i18n-title="@@word_card.generated_title"
            title="Suggested by the model and not reviewed yet"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="size-3.5 fill-current">
              <path
                d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12 6.6 8.4 3 7l3.6-1.4L8 2zm7 8l.9 2.1L18 13l-2.1.9L15 16l-.9-2.1L12 13l2.1-.9L15 10z"
              />
            </svg>
            <ng-container i18n="@@word_card.generated">Generated</ng-container>
          </span>
        }
        <span class="flex items-center gap-2 text-muted" [attr.title]="word().level | levelLabel">
          <span class="sr-only">{{ word().level | levelLabel }}</span>
          <span aria-hidden="true" class="flex items-end gap-0.5">
            @for (step of steps; track step) {
              <span
                class="w-1 rounded-full"
                [style.height.px]="4 + step * 3"
                [class.bg-accent]="step <= word().level"
                [class.bg-line]="step > word().level"
              ></span>
            }
          </span>
        </span>
      </div>

      <p
        class="mt-4 text-3xl font-bold leading-tight tracking-tight break-words"
        [attr.lang]="track().target"
        [attr.dir]="targetDirection()"
        data-testid="word"
      >
        {{ word().word }}
      </p>
      @if (word().transliteration) {
        <p class="mt-0.5 text-sm text-muted" dir="ltr">{{ word().transliteration }}</p>
      }

      <p
        class="mt-3 text-lg font-medium text-accent"
        [attr.lang]="track().helper"
        [attr.dir]="helperDirection()"
        data-testid="translation"
      >
        {{ word().translation }}
      </p>

      <p class="mt-auto pt-4 text-sm text-muted" dir="auto">
        <span class="mb-3 block border-t border-line"></span>
        {{ word().reason }}
      </p>
    </article>
  `,
})
export class WordCard {
  private readonly catalog = inject(Catalog);

  readonly word = input.required<SuggestedWord>();
  readonly track = input.required<Track>();

  protected readonly steps = [1, 2, 3];
  protected readonly targetDirection = computed(() => this.catalog.direction(this.track().target));
  protected readonly helperDirection = computed(() => this.catalog.direction(this.track().helper));
}
