import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, inject, signal } from '@angular/core';
import { Level } from '../api/types';
import { Catalog } from '../core/catalog';
import { SettingsStore } from '../core/settings';
import { LevelLabelPipe } from './level-label.pipe';

const ABOVE: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -10 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 10 },
];

const PILL =
  'rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent';
const PILL_ON = 'border-accent bg-accent text-white';
const PILL_OFF = 'border-line bg-surface text-ink hover:border-accent/50';

/** What the user is learning, as a chip above the input; a tap opens the choices as buttons. */
@Component({
  selector: 'app-settings-bar',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, LevelLabelPipe],
  template: `
    <button
      type="button"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      (click)="open.set(!open())"
      class="inline-flex items-center gap-2 rounded-full bg-accent-soft py-1.5 ps-2.5 pe-3 text-sm font-medium text-accent hover:bg-accent/15"
      [attr.aria-expanded]="open()"
      aria-haspopup="dialog"
      data-testid="settings-button"
    >
      <span class="size-2 rounded-full bg-mint"></span>
      <span>{{ summary() }}</span>
      <span class="text-accent/50">/</span>
      <span>{{ settings().level | levelLabel }}</span>
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="open.set(false)"
      (detach)="open.set(false)"
    >
      <div
        role="dialog"
        i18n-aria-label="@@settings.title"
        aria-label="Settings"
        class="w-[min(26rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-4 shadow-xl shadow-accent/10"
        (keydown.escape)="open.set(false)"
      >
        <p id="settings-learn" class="mb-2 text-sm font-semibold" i18n="@@settings.learn">Learn</p>
        <div role="radiogroup" aria-labelledby="settings-learn" class="mb-4 flex flex-wrap gap-1.5">
          @for (language of catalog.languages(); track language.code) {
            <button
              type="button"
              role="radio"
              [attr.aria-checked]="settings().target === language.code"
              [class]="pill(settings().target === language.code)"
              (click)="store.update({ target: language.code })"
            >
              {{ catalog.name(language.code, true) }}
            </button>
          }
        </div>

        <p id="settings-helper" class="mb-2 text-sm font-semibold" i18n="@@settings.helper">
          Translate to
        </p>
        <div
          role="radiogroup"
          aria-labelledby="settings-helper"
          class="mb-4 flex flex-wrap gap-1.5"
        >
          @for (language of catalog.languages(); track language.code) {
            <button
              type="button"
              role="radio"
              [attr.aria-checked]="settings().helper === language.code"
              [class]="pill(settings().helper === language.code)"
              (click)="store.update({ helper: language.code })"
            >
              {{ catalog.name(language.code, true) }}
            </button>
          }
        </div>

        <p id="settings-level" class="mb-2 text-sm font-semibold" i18n="@@settings.level">Level</p>
        <div role="radiogroup" aria-labelledby="settings-level" class="flex flex-wrap gap-1.5">
          @for (level of levels; track level) {
            <button
              type="button"
              role="radio"
              [attr.aria-checked]="settings().level === level"
              [class]="pill(settings().level === level)"
              (click)="store.update({ level })"
              [attr.data-testid]="'level-' + (level ?? 'all')"
            >
              {{ level | levelLabel }}
            </button>
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class SettingsBar {
  protected readonly catalog = inject(Catalog);
  protected readonly store = inject(SettingsStore);

  protected readonly settings = this.store.settings;
  protected readonly open = signal(false);
  protected readonly positions = ABOVE;
  protected readonly levels: (Level | null)[] = [null, 1, 2, 3];

  protected readonly summary = computed(() => {
    const { target, helper } = this.settings();
    const targetName = this.catalog.name(target, true);
    const helperName = this.catalog.name(helper);
    return $localize`:@@settings.summary:${targetName}:target: from ${helperName}:helper:`;
  });

  protected pill(selected: boolean): string {
    return `${PILL} ${selected ? PILL_ON : PILL_OFF}`;
  }
}
