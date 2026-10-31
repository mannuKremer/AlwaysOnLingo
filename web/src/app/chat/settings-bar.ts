import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, inject, signal } from '@angular/core';
import { Level } from '../api/types';
import { Catalog } from '../core/catalog';
import { SettingsStore } from '../core/settings';
import { config } from '../config';
import { currentLocale, nativeLocaleName, setLocale } from '../../i18n';
import { LevelLabelPipe } from './level-label.pipe';

const ABOVE: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
];

/** The track and level as one small line above the input; a tap opens the picker. */
@Component({
  selector: 'app-settings-bar',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, LevelLabelPipe],
  template: `
    <button
      type="button"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      (click)="open.set(!open())"
      class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm text-muted hover:bg-ink/5 hover:text-ink"
      [attr.aria-expanded]="open()"
      aria-haspopup="dialog"
      data-testid="settings-button"
    >
      <span>{{ summary() }}</span>
      <span aria-hidden="true">·</span>
      <span>{{ settings().level | levelLabel }}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" class="size-4 fill-current">
        <path d="M5.5 7.5L10 12l4.5-4.5 1 1L10 14 4.5 8.5z" />
      </svg>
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
        class="w-72 rounded-2xl bg-white p-4 shadow-lg ring-1 ring-ink/10"
        (keydown.escape)="open.set(false)"
      >
        <label
          class="block text-xs font-medium text-muted"
          for="settings-target"
          i18n="@@settings.learn"
          >Learn</label
        >
        <select
          id="settings-target"
          class="mt-1 mb-3 w-full rounded-lg border border-ink/10 bg-white px-2 py-1.5 text-ink"
          [value]="settings().target"
          (change)="pick('target', $event)"
        >
          @for (language of catalog.languages(); track language.code) {
            <option [value]="language.code">{{ catalog.name(language.code, true) }}</option>
          }
        </select>

        <label
          class="block text-xs font-medium text-muted"
          for="settings-helper"
          i18n="@@settings.helper"
          >Translate to</label
        >
        <select
          id="settings-helper"
          class="mt-1 mb-3 w-full rounded-lg border border-ink/10 bg-white px-2 py-1.5 text-ink"
          [value]="settings().helper"
          (change)="pick('helper', $event)"
        >
          @for (language of catalog.languages(); track language.code) {
            <option [value]="language.code">{{ catalog.name(language.code, true) }}</option>
          }
        </select>

        <label
          class="block text-xs font-medium text-muted"
          for="settings-level"
          i18n="@@settings.level"
          >Level</label
        >
        <select
          id="settings-level"
          class="mt-1 w-full rounded-lg border border-ink/10 bg-white px-2 py-1.5 text-ink"
          [value]="settings().level ?? ''"
          (change)="pick('level', $event)"
        >
          <option value="">{{ null | levelLabel }}</option>
          @for (level of levels; track level) {
            <option [value]="level">{{ level | levelLabel }}</option>
          }
        </select>

        <label
          class="mt-4 block border-t border-ink/10 pt-3 text-xs font-medium text-muted"
          for="settings-locale"
          i18n="@@settings.interface"
          >Interface language</label
        >
        <select
          id="settings-locale"
          class="mt-1 w-full rounded-lg border border-ink/10 bg-white px-2 py-1.5 text-ink"
          [value]="locale"
          (change)="pickLocale($event)"
        >
          @for (option of locales; track option.code) {
            <option [value]="option.code">{{ option.name }}</option>
          }
        </select>
      </div>
    </ng-template>
  `,
})
export class SettingsBar {
  protected readonly catalog = inject(Catalog);
  private readonly store = inject(SettingsStore);

  protected readonly settings = this.store.settings;
  protected readonly open = signal(false);
  protected readonly positions = ABOVE;
  protected readonly levels: Level[] = [1, 2, 3];
  protected readonly locale = currentLocale();
  protected readonly locales = config.interfaceLocales.map((code) => ({
    code,
    name: nativeLocaleName(code),
  }));

  protected readonly summary = computed(() => {
    const { target, helper } = this.settings();
    const targetName = this.catalog.name(target, true);
    const helperName = this.catalog.name(helper);
    return $localize`:@@settings.summary:${targetName}:target: from ${helperName}:helper:`;
  });

  protected pick(field: 'target' | 'helper' | 'level', event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (field === 'level') {
      this.store.update({ level: value ? (Number(value) as Level) : null });
    } else {
      this.store.update({ [field]: value });
    }
  }

  /** The interface language loads before the app starts, so changing it reloads the page. */
  protected pickLocale(event: Event): void {
    setLocale((event.target as HTMLSelectElement).value);
  }
}
