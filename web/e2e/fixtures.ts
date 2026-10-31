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

/** A Supabase session as the auth client stores it. The token is never checked: the service is a fixture too. */
function fakeSession(email: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const payload = Buffer.from(JSON.stringify({ sub: 'user-1', email, exp: expiresAt })).toString(
    'base64url',
  );
  return {
    access_token: `eyJhbGciOiJFUzI1NiJ9.${payload}.signature`,
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: 'user-1', aud: 'authenticated', email, app_metadata: { provider: 'google' } },
  };
}

/**
 * Starts the page signed in as `email`, with the service answering /me with `meStatus`
 * (200 invited, 403 not invited). Supabase Auth itself is never reached.
 */
export async function signIn(
  page: Page,
  email = 'mannu@example.com',
  meStatus = 200,
  meDetail = 'This account is not invited',
): Promise<void> {
  await page.addInitScript(([key, session]) => localStorage.setItem(key, JSON.stringify(session)), [
    'alwaysonlingo.auth',
    fakeSession(email),
  ] as const);
  await page.route('**/auth/v1/**', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/me', (route) =>
    meStatus === 200
      ? route.fulfill({ json: { caller: 'user:user-1', daily_limit: 50 } })
      : route.fulfill({ status: meStatus, json: { detail: meDetail } }),
  );
}
