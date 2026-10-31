export type Theme = 'system' | 'light' | 'dark';

const THEME_KEY = 'theme';
const darkQuery = '(prefers-color-scheme: dark)';

/** The stored choice; 'system' follows the operating system. */
export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

/** Puts the `dark` class on <html> before the app starts, so the page never flashes the wrong theme. */
export function applyTheme(theme: Theme = readTheme()): void {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia(darkQuery).matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

export function storeTheme(theme: Theme): void {
  try {
    if (theme === 'system') {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, theme);
    }
  } catch {
    // The choice then lasts only for this visit.
  }
  applyTheme(theme);
}

/** Keeps 'system' in step when the operating system switches between light and dark. */
export function followSystemTheme(): void {
  matchMedia(darkQuery).addEventListener('change', () => {
    if (readTheme() === 'system') {
      applyTheme('system');
    }
  });
}
