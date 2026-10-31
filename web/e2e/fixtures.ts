import { Page } from '@playwright/test';

export const languages = [
  { code: 'en', nativeName: 'English', englishName: 'English', isRightToLeft: false },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', isRightToLeft: true },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', isRightToLeft: false },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', isRightToLeft: false },
];

export const suggestion = {
  words: [
    {
      word: 'врач',
      translation: 'רופא',
      transliteration: 'vrach',
      level: 1,
      reason: 'Who you will see',
      concept_id: 'doctor',
      verified: true,
    },
    {
      word: 'температура',
      translation: 'חום',
      transliteration: null,
      level: 1,
      reason: 'Your symptom',
      concept_id: null,
      verified: false,
    },
  ],
  from_catalog: 1,
  generated: 1,
  model: 'fake',
};

/** Replaces the CDN catalog with a small one in which Russian with Hebrew is the default track. */
export async function fakeCatalog(page: Page): Promise<void> {
  await page.route('**/content/manifest.json', (route) =>
    route.fulfill({ json: { version: 1, path: 'concepts/v1.json' } }),
  );
  await page.route('**/content/concepts/v1.json', (route) =>
    route.fulfill({
      json: { version: 1, languages, defaultTrack: { target: 'ru', helper: 'he' }, concepts: [] },
    }),
  );
}
