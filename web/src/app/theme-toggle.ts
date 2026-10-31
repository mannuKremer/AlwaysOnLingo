import { Component, computed, signal } from '@angular/core';
import { Theme, readTheme, storeTheme } from '../theme';

const NEXT: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };

/** Cycles the theme: as the system, light, dark. */
@Component({
  selector: 'app-theme-toggle',
  template: `
    <button
      type="button"
      class="grid size-9 place-items-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
      [attr.title]="label()"
      [attr.aria-label]="label()"
      (click)="cycle()"
      data-testid="theme-toggle"
    >
      <!-- Icons: Lucide (ISC license). -->
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        class="size-5"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        @switch (theme()) {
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
  `,
})
export class ThemeToggle {
  protected readonly theme = signal<Theme>(readTheme());
  protected readonly label = computed(() => {
    switch (this.theme()) {
      case 'light':
        return $localize`:@@theme.light:Light theme`;
      case 'dark':
        return $localize`:@@theme.dark:Dark theme`;
      default:
        return $localize`:@@theme.system:Theme as the system`;
    }
  });

  protected cycle(): void {
    const next = NEXT[this.theme()];
    this.theme.set(next);
    storeTheme(next);
  }
}
