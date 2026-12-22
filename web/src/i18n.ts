import { loadTranslations } from '@angular/localize';

const LOCALE_KEY = 'locale';

/** The interface languages: English is built in, each other one is public/i18n/<code>.json. */
export const INTERFACE_LOCALES = ['en', 'he', 'ru', 'it'] as const;

/** One of the interface languages, as a language code. */
export type InterfaceLocale = (typeof INTERFACE_LOCALES)[number];

const SOURCE_LOCALE: InterfaceLocale = 'en';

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
export function setLocale(locale: InterfaceLocale): void {
  try {
    localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    return;
  }
  location.reload();
}

/** The interface language now in use. */
export function currentLocale(): InterfaceLocale {
  const lang = document.documentElement.lang;
  return isInterfaceLocale(lang) ? lang : SOURCE_LOCALE;
}

/** A language's name in itself (English, עברית), for the language picker. */
export function nativeLocaleName(locale: InterfaceLocale): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    return locale;
  }
}

/** The stored choice; anything that is not an interface language (an old or edited value) is English. */
function readStoredLocale(): InterfaceLocale {
  try {
    const stored = localStorage.getItem(LOCALE_KEY);
    return isInterfaceLocale(stored) ? stored : SOURCE_LOCALE;
  } catch {
    return SOURCE_LOCALE;
  }
}

function isInterfaceLocale(value: string | null): value is InterfaceLocale {
  return (INTERFACE_LOCALES as readonly (string | null)[]).includes(value);
}

/** A time of day in the user's clock and interface language, like 02:00. */
export function clockTime(date: Date): string {
  return new Intl.DateTimeFormat(currentLocale(), { hour: '2-digit', minute: '2-digit' }).format(
    date,
  );
}
