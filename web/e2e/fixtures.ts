import { Page, Route } from '@playwright/test';

export const languages = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    isRightToLeft: false,
    speechLocale: 'en-US',
  },
  {
    code: 'he',
    nativeName: 'עברית',
    englishName: 'Hebrew',
    isRightToLeft: true,
    speechLocale: 'he-IL',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    englishName: 'Italian',
    isRightToLeft: false,
    speechLocale: 'it-IT',
  },
  {
    code: 'ru',
    nativeName: 'Русский',
    englishName: 'Russian',
    isRightToLeft: false,
    speechLocale: 'ru-RU',
  },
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
  title: 'A visit to the doctor',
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
  title: 'A visit to the doctor',
  target: 'ru',
  helper: 'he',
  messages: [
    {
      role: 'user',
      text: 'I need to see a doctor, I have a fever',
      added: [],
      removed: [],
      comparisons: [],
    },
    {
      role: 'assistant',
      text: firstTurn.message,
      added: firstTurn.added,
      removed: [],
      comparisons: [],
    },
    { role: 'user', text: 'I know температура', added: [], removed: [], comparisons: [] },
    {
      role: 'assistant',
      text: secondTurn.message,
      added: secondTurn.added,
      removed: secondTurn.removed,
      comparisons: [],
    },
  ],
  words: secondTurn.words,
  known: ['температура'],
};

/** A moment `days` before now, as the service writes updated_at. */
export function daysAgo(days: number, hour = 12): string {
  const moment = new Date();
  moment.setDate(moment.getDate() - days);
  moment.setHours(hour, 0, 0, 0);
  return moment.toISOString();
}

/** The list of conversations as GET /conversations returns it: one in each date group, one untitled. */
export const pastConversations = [
  {
    id: conversationId,
    title: 'A visit to the doctor',
    target: 'ru',
    helper: 'he',
    updated_at: daysAgo(0),
  },
  {
    id: '8b1c2d3e-2222-4333-8444-555566667777',
    title: 'Un caffè a Roma',
    target: 'it',
    helper: 'en',
    updated_at: daysAgo(1),
  },
  {
    id: '9c2d3e4f-3333-4444-8555-666677778888',
    title: null,
    target: 'ru',
    helper: 'he',
    updated_at: daysAgo(3),
  },
  {
    id: 'ad3e4f50-4444-4555-8666-777788889999',
    title: 'Job interview',
    target: 'en',
    helper: 'he',
    updated_at: daysAgo(30),
  },
];

/** GET /conversations answers with `items`; other methods go on to the routes added before this one. */
export async function fakeHistory(page: Page, items: unknown[] = []): Promise<void> {
  await page.route('**/api/conversations', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: items }) : route.fallback(),
  );
}

/** POST /conversations/runs (a first message, as an AG-UI run) goes to `handler`. */
export async function onStart(page: Page, handler: (route: Route) => unknown): Promise<void> {
  await page.route('**/api/conversations/runs', handler);
}

/**
 * A finished turn as the service streams it: AG-UI events, one SSE frame each. The words it adds come
 * as word_found while the model writes, all but the last, which comes with the state, as in the service.
 */
export function streamed({
  message,
  ...state
}: typeof firstTurn & { remembered?: unknown; already_known?: string[] }) {
  const found = state.words.filter((word) => state.added.includes(word.word)).slice(0, -1);
  const events = [
    { type: 'RUN_STARTED', threadId: 't', runId: 'r' },
    { type: 'STEP_STARTED', stepName: 'choose' },
    ...found.map((word) => ({ type: 'CUSTOM', name: 'word_found', value: word })),
    { type: 'STEP_FINISHED', stepName: 'choose' },
    { type: 'TEXT_MESSAGE_START', messageId: 'm', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm', delta: message },
    { type: 'TEXT_MESSAGE_END', messageId: 'm' },
    { type: 'STATE_SNAPSHOT', snapshot: state },
    { type: 'RUN_FINISHED', threadId: 't', runId: 'r' },
  ];
  return {
    contentType: 'text/event-stream',
    body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
  };
}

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
  // No past conversations unless a test says otherwise.
  await fakeHistory(page);
  // Nothing remembered, for the tests that open the settings.
  await page.route('**/api/memory', (route) =>
    route.fulfill({ json: { available: true, enabled: true, known_words: [] } }),
  );
  await page.route('**/api/me', (route) =>
    meStatus === 200
      ? route.fulfill({ json: { caller: 'user:user-1', daily_limit: 50 } })
      : route.fulfill({ status: meStatus, json: { detail: meDetail } }),
  );
}

/** Two saved lists as GET /lists returns them, the first on the Lock Screen. */
export const savedLists = [
  {
    id: 'list-doctor',
    title: 'A visit to the doctor',
    target: 'ru',
    helper: 'he',
    conversation_id: conversationId,
    on_lock_screen: true,
    word_count: 8,
    preview: [
      { word: 'врач', translation: 'רופא' },
      { word: 'аптека', translation: 'בית מרקחת' },
    ],
    updated_at: daysAgo(0),
  },
  {
    id: 'list-cafe',
    title: 'Un caffè a Roma',
    target: 'it',
    helper: 'en',
    conversation_id: null,
    on_lock_screen: false,
    word_count: 2,
    preview: [
      { word: 'caffè', translation: 'coffee' },
      { word: 'il conto', translation: 'the bill' },
    ],
    updated_at: daysAgo(2),
  },
];

/** GET /lists answers with `items`; other methods go on to the routes added before this one. */
export async function fakeLists(page: Page, items: unknown[] = []): Promise<void> {
  await page.route('**/api/lists', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: items }) : route.fallback(),
  );
}
