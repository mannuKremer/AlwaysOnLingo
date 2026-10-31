import { Component, computed, inject, input } from '@angular/core';
import { SuggestedWord } from '../api/types';
import { Catalog, Track } from '../core/catalog';
import { LevelLabelPipe } from './level-label.pipe';

/** One suggested word, designed like the word card on the iPhone. */
@Component({
  selector: 'app-word-card',
  imports: [LevelLabelPipe],
  template: `
    <article
      class="flex h-full flex-col gap-3 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-ink/5"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p
            class="text-2xl font-semibold tracking-tight text-ink break-words"
            [attr.lang]="track().target"
            [attr.dir]="targetDirection()"
            data-testid="word"
          >
            {{ word().word }}
          </p>
          @if (word().transliteration) {
            <p class="mt-0.5 text-sm text-muted" dir="ltr">{{ word().transliteration }}</p>
          }
        </div>
        @if (word().verified) {
          <span
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-verified/10 px-2 py-1 text-xs font-medium text-verified"
            i18n-title="@@word_card.verified_title"
            title="This word is in the reviewed catalog"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="size-3.5 fill-current">
              <path
                d="M10 1.5l2.2 1.6 2.7-.2.8 2.6 2.2 1.6-.9 2.6.9 2.6-2.2 1.6-.8 2.6-2.7-.2L10 18.5l-2.2-1.6-2.7.2-.8-2.6-2.2-1.6.9-2.6-.9-2.6 2.2-1.6.8-2.6 2.7.2L10 1.5zm-1 11.3l5-5-1.2-1.2L9 10.4 7.2 8.6 6 9.8l3 3z"
              />
            </svg>
            <ng-container i18n="@@word_card.verified">Catalog</ng-container>
          </span>
        } @else {
          <span
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-generated/10 px-2 py-1 text-xs font-medium text-generated"
            i18n-title="@@word_card.generated_title"
            title="Suggested by the model and not reviewed yet"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="size-3.5 fill-current">
              <path
                d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12 6.6 8.4 3 7l3.6-1.4L8 2zm7 8l.9 2.1L18 13l-2.1.9L15 16l-.9-2.1L12 13l2.1-.9L15 10zm-4 4l.6 1.4L13 16l-1.4.6L11 18l-.6-1.4L9 16l1.4-.6L11 14z"
              />
            </svg>
            <ng-container i18n="@@word_card.generated">Generated</ng-container>
          </span>
        }
      </div>

      <p
        class="text-lg text-ink/80"
        [attr.lang]="track().helper"
        [attr.dir]="helperDirection()"
        data-testid="translation"
      >
        {{ word().translation }}
      </p>

      <div class="mt-auto flex items-end justify-between gap-3 pt-1">
        <p class="text-sm text-muted" dir="auto">{{ word().reason }}</p>
        <span
          class="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent"
        >
          {{ word().level | levelLabel }}
        </span>
      </div>
    </article>
  `,
})
export class WordCard {
  private readonly catalog = inject(Catalog);

  readonly word = input.required<SuggestedWord>();
  readonly track = input.required<Track>();

  protected readonly targetDirection = computed(() => this.catalog.direction(this.track().target));
  protected readonly helperDirection = computed(() => this.catalog.direction(this.track().helper));
}
