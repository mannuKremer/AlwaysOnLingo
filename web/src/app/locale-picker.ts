import { CdkMenu, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component } from '@angular/core';
import { config } from './config';
import { currentLocale, nativeLocaleName, setLocale } from '../i18n';

/** The interface language, for the whole site. Choosing one reloads the page. */
@Component({
  selector: 'app-locale-picker',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItemRadio],
  template: `
    <button
      type="button"
      [cdkMenuTriggerFor]="menu"
      class="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-medium hover:border-accent/50"
      i18n-aria-label="@@nav.interface_language"
      aria-label="Interface language"
      data-testid="locale-picker"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        class="size-4 text-accent"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <circle cx="12" cy="12" r="9" />
        <path
          d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"
        />
      </svg>
      {{ currentName }}
    </button>

    <ng-template #menu>
      <div
        cdkMenu
        class="mt-2 min-w-44 rounded-2xl border border-line bg-surface p-1.5 shadow-xl shadow-accent/10"
      >
        @for (option of locales; track option.code) {
          <button
            cdkMenuItemRadio
            [cdkMenuItemChecked]="option.code === locale"
            (cdkMenuItemTriggered)="pick(option.code)"
            [attr.lang]="option.code"
            class="flex w-full items-center justify-between gap-6 rounded-xl px-3 py-2 text-start text-sm hover:bg-accent-soft focus:bg-accent-soft focus:outline-none"
          >
            <span [class.font-semibold]="option.code === locale">{{ option.name }}</span>
            @if (option.code === locale) {
              <span class="size-2 rounded-full bg-mint"></span>
            }
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class LocalePicker {
  protected readonly locale = currentLocale();
  protected readonly currentName = nativeLocaleName(this.locale);
  protected readonly locales = config.interfaceLocales.map((code) => ({
    code,
    name: nativeLocaleName(code),
  }));

  protected pick(code: string): void {
    if (code !== this.locale) {
      setLocale(code);
    }
  }
}
