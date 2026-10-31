import { Component } from '@angular/core';
import { config } from './config';
import { currentLocale, nativeLocaleName, setLocale } from '../i18n';

/** The interface language, kept apart from the learning settings. Choosing one reloads the page. */
@Component({
  selector: 'app-locale-picker',
  template: `
    <label
      class="relative flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-ink/5 hover:text-ink"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="size-4 shrink-0 fill-current">
        <path
          d="M10 2a8 8 0 100 16 8 8 0 000-16zm5.9 7h-2.5a12 12 0 00-1-4.6A6 6 0 0115.9 9zM10 4c.8 1 1.4 2.9 1.5 5h-3C8.6 6.9 9.2 5 10 4zM7.6 4.4a12 12 0 00-1 4.6H4.1a6 6 0 013.5-4.6zM4.1 11h2.5a12 12 0 001 4.6A6 6 0 014.1 11zM10 16c-.8-1-1.4-2.9-1.5-5h3c-.1 2.1-.7 4-1.5 5zm2.4-.4a12 12 0 001-4.6h2.5a6 6 0 01-3.5 4.6z"
        />
      </svg>
      <span class="sr-only" i18n="@@nav.interface_language">Interface language</span>
      <select
        class="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent outline-none"
        (change)="pick($event)"
        data-testid="locale-picker"
      >
        @for (option of locales; track option.code) {
          <option [value]="option.code" [selected]="option.code === locale">
            {{ option.name }}
          </option>
        }
      </select>
    </label>
  `,
})
export class LocalePicker {
  protected readonly locale = currentLocale();
  protected readonly locales = config.interfaceLocales.map((code) => ({
    code,
    name: nativeLocaleName(code),
  }));

  protected pick(event: Event): void {
    setLocale((event.target as HTMLSelectElement).value);
  }
}
