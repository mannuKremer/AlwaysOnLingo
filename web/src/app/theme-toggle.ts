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
      @switch (theme()) {
        @case ('light') {
          <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5 fill-current">
            <path
              d="M10 6.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM9 1h2v3H9zm0 15h2v3H9zM1 9h3v2H1zm15 0h3v2h-3zM3.5 4.9l1.4-1.4 2.1 2.1L5.6 7zm9.5 9.5l1.4-1.4 2.1 2.1-1.4 1.4zM3.5 15.1l2.1-2.1L7 14.4l-2.1 2.1zm9.5-9.5l2.1-2.1 1.4 1.4L14.4 7z"
            />
          </svg>
        }
        @case ('dark') {
          <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5 fill-current">
            <path d="M8 2a7 7 0 108.9 8.9A6 6 0 018 2z" />
          </svg>
        }
        @default {
          <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5 fill-current">
            <path d="M2 4h16v10H2zm2 2v6h12V6zm3 10h6v2H7z" />
          </svg>
        }
      }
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
