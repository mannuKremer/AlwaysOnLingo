import { Page } from '@playwright/test';

export const languages = [
  { code: 'en', nativeName: 'English', englishName: 'English', isRightToLeft: false },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', isRightToLeft: true },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', isRightToLeft: false },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', isRightToLeft: false },
];

const doctor = {
  word: 'врач',
  translation: 'רופא',
  transliteration: 'vrach',
  level: 1,
  reason: 'Who you will see',
  concept_id: 'doctor',
  verified: true,
};
const fever = {
  word: 'температура',
  translation: 'חום',
  transliteration: null,
  level: 1,
  reason: 'Your symptom',
  concept_id: null,
  verified: false,
};
const pharmacy = { ...fever, word: 'аптека', translation: 'בית מרקחת', reason: 'Medicine' };

export const conversationId = '7f3a0c2e-1111-4222-8333-444455556666';

/** The first answer of a conversation, then a second turn that swaps one word. */
export const firstTurn = {
  conversation_id: conversationId,
  message: 'Words for a visit to the doctor',
  words: [doctor, fever],
  added: ['врач', 'температура'],
  removed: [],
  model: 'fake',
};
export const secondTurn = {
  ...firstTurn,
  message: 'Swapped one word',
  words: [doctor, pharmacy],
  added: ['аптека'],
  removed: ['температура'],
};

/** The same conversation as GET /conversations/:id returns it after the two turns. */
export const savedConversation = {
  id: conversationId,
  target: 'ru',
  helper: 'he',
  messages: [
    { role: 'user', text: 'I need to see a doctor, I have a fever', added: [], removed: [] },
    { role: 'assistant', text: firstTurn.message, added: firstTurn.added, removed: [] },
    { role: 'user', text: 'I know температура', added: [], removed: [] },
    {
      role: 'assistant',
      text: secondTurn.message,
      added: secondTurn.added,
      removed: secondTurn.removed,
    },
  ],
  words: secondTurn.words,
  known: ['температура'],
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
