import { loadTranslations } from '@angular/localize';

const LOCALE_KEY = 'locale';
const SOURCE_LOCALE = 'en';

/** A translation file in public/i18n: what `npm run i18n:extract` produces, plus the direction. */
interface LocaleFile {
  locale: string;
  direction: 'ltr' | 'rtl';
  translations: Record<string, string>;
}

/**
 * Loads the interface translations before the app starts. English is built in;
 * any other locale comes from public/i18n/<locale>.json. A missing or broken file
 * falls back to English, so the app always starts.
 */
export async function loadLocale(): Promise<void> {
  const locale = readStoredLocale();
  if (locale === SOURCE_LOCALE) {
    return;
  }
  try {
    const response = await fetch(`i18n/${locale}.json`);
    if (!response.ok) {
      return;
    }
    const file = (await response.json()) as LocaleFile;
    loadTranslations(file.translations);
    document.documentElement.lang = file.locale;
    document.documentElement.dir = file.direction;
  } catch {
    // Keep English.
  }
}

/** Changes the interface language. Translations load before the app starts, so the page reloads. */
export function setLocale(locale: string): void {
  try {
    localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    return;
  }
  location.reload();
}

/** The interface language now in use. */
export function currentLocale(): string {
  return document.documentElement.lang || SOURCE_LOCALE;
}

/** A language's name in itself (English, עברית), for the language picker. */
export function nativeLocaleName(locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    return locale;
  }
}

function readStoredLocale(): string {
  try {
    return localStorage.getItem(LOCALE_KEY) ?? SOURCE_LOCALE;
  } catch {
    return SOURCE_LOCALE;
  }
}
