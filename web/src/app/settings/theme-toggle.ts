import { Component, signal } from '@angular/core';
import { Theme, readTheme, storeTheme } from '../../theme';

interface ThemeOption {
  value: Theme;
  label: string;
}

/** Light, dark or as the system, as three small buttons, so the current choice is always visible. */
@Component({
  selector: 'app-theme-toggle',
  templateUrl: './theme-toggle.html',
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
