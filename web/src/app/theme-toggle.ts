import { Component, signal } from '@angular/core';
import { Theme, readTheme, storeTheme } from '../theme';

interface ThemeOption {
  value: Theme;
  label: string;
}

/** Light, dark or as the system, as three small buttons, so the current choice is always visible. */
@Component({
  selector: 'app-theme-toggle',
  template: `
    <div
      role="radiogroup"
      i18n-aria-label="@@theme.label"
      aria-label="Theme"
      class="flex h-9 items-center rounded-full border border-line bg-surface p-0.5"
    >
      @for (option of options; track option.value) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="theme() === option.value"
          [attr.title]="option.label"
          [attr.aria-label]="option.label"
          (click)="choose(option.value)"
          class="grid size-8 place-items-center rounded-full text-muted transition-colors hover:text-ink"
          [class.bg-accent]="theme() === option.value"
          [class.!text-white]="theme() === option.value"
          [attr.data-testid]="'theme-' + option.value"
        >
          <!-- Icons: Lucide (ISC license). -->
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            class="size-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            @switch (option.value) {
              @case ('light') {
                <circle cx="12" cy="12" r="4" />
                <path
                  d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
                />
              }
              @case ('dark') {
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              }
              @default {
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <path d="M8 21h8M12 17v4" />
              }
            }
          </svg>
        </button>
      }
    </div>
  `,
})
export class ThemeToggle {
  protected readonly theme = signal<Theme>(readTheme());
  protected readonly options: ThemeOption[] = [
    { value: 'light', label: $localize`:@@theme.light:Light theme` },
    { value: 'dark', label: $localize`:@@theme.dark:Dark theme` },
    { value: 'system', label: $localize`:@@theme.system:Theme as the system` },
  ];

  protected choose(theme: Theme): void {
    this.theme.set(theme);
    storeTheme(theme);
  }
}
