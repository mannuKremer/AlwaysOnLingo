import { Page, Route, expect, test } from '@playwright/test';
import { fakeCatalog, firstTurn, onStart, signIn, streamed } from './fixtures';

const coffee = { id: 'k-1', target: 'ru', word: 'кофе', created_at: '2026-12-28T10:00:00Z' };

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
});

/** Says "I know кофе" in a new conversation, and the reply remembers it. */
async function sayIKnow(page: Page, remembered: unknown): Promise<void> {
  await onStart(page, (route) => route.fulfill(streamed({ ...firstTurn, remembered })));
  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('I know кофе');
  await page.getByTestId('chat-input').press('Enter');
  await expect(page.getByTestId('reply-text')).toBeVisible();
}

test('a reply says what it remembered, and Undo with the keyboard forgets it', async ({ page }) => {
  const deleted: string[] = [];
  let status = 500;
  await page.route('**/api/memory/known-words/*', (route) => {
    deleted.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status });
  });
  await sayIKnow(page, { known_words: [coffee], forgotten: [] });
  const line = page.getByTestId('remembered-known');
  const undo = page.getByTestId('remembered-undo');
  await expect(line).toHaveText('Remembered: you know кофе');

  await undo.focus();
  await page.keyboard.press('Enter');
  await expect(line).toHaveText('That did not work, кофе is still remembered as known.');

  status = 204;
  await page.keyboard.press('Tab'); // the focus stayed on the line, right before Undo
  await expect(undo).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(line).toHaveText('Undone. New conversations may suggest кофе again.');
  await expect(undo).toBeHidden();
  expect(deleted).toEqual(Array(2).fill('DELETE /api/memory/known-words/k-1'));
});

test('a word that is not known any more is named, without Undo', async ({ page }) => {
  await sayIKnow(page, { known_words: [], forgotten: ['кофе'] });
  await expect(page.getByTestId('remembered-forgotten')).toHaveText(
    'No longer remembered as known: кофе',
  );
  await expect(page.getByTestId('remembered-undo')).toHaveCount(0);
});

test('a reply that remembered nothing has no such line', async ({ page }) => {
  await sayIKnow(page, null);
  await expect(page.getByTestId('remembered')).toHaveCount(0);
});

const tea = { ...coffee, id: 'k-2', word: 'чай' };
const bill = { ...coffee, id: 'k-3', word: 'il conto', target: 'it' };

/** A service that keeps this memory; `fails` makes its next change fail. */
async function fakeMemory(page: Page, words: (typeof coffee)[], available = true) {
  const memory = { available, enabled: true, known_words: words };
  const service = { memory, fails: false };
  await page.route('**/api/memory**', answer);
  await page.route('**/api/memory/known-words/*', answer);
  function answer(route: Route) {
    const request = route.request();
    const method = request.method();
    if (method !== 'GET' && service.fails) {
      service.fails = false;
      return route.fulfill({ status: 500 });
    }
    if (method === 'PATCH') memory.enabled = request.postDataJSON().enabled;
    if (method === 'DELETE') {
      const id = new URL(request.url()).pathname.split('/known-words/')[1];
      memory.known_words = id ? memory.known_words.filter((word) => word.id !== id) : [];
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: memory });
  }
  return service;
}

test('the settings show the known words by language, and delete them with the keyboard', async ({
  page,
}) => {
  const service = await fakeMemory(page, [coffee, bill, tea]);
  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  const memory = page.getByTestId('memory');
  await expect(memory.getByRole('heading', { level: 4 })).toHaveText(['Italian', 'Russian']);
  await expect(memory.getByTestId('memory-word')).toHaveText(['il conto', 'кофе', 'чай']);

  await memory.getByRole('button', { name: 'Delete кофе' }).press('Enter');
  await expect(memory.getByTestId('memory-word')).toHaveText(['il conto', 'чай']);
  await expect(memory.getByRole('button', { name: 'Delete чай' })).toBeFocused();

  await memory.getByTestId('memory-delete-all').press('Enter');
  await expect(memory.getByTestId('memory-delete-all-cancel')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(memory.getByTestId('memory-delete-all')).toBeFocused();
  expect(service.memory.known_words).toHaveLength(2);

  await page.keyboard.press('Enter');
  await memory.getByTestId('memory-delete-all-confirm').press('Enter');
  await expect(memory.getByTestId('memory-empty')).toBeVisible();
  await expect(memory).toBeFocused();
  expect(service.memory.known_words).toHaveLength(0);
});

test('the switch turns memory off, keeps the words, and goes back when that fails', async ({
  page,
}) => {
  const service = await fakeMemory(page, [coffee]);
  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  const memorySwitch = page.getByRole('switch', { name: 'Remember the words I know' });
  await expect(memorySwitch).toBeChecked();

  await memorySwitch.click();
  await expect(memorySwitch).not.toBeChecked();
  await expect(page.getByTestId('memory-word')).toHaveText('кофе');
  expect(service.memory.enabled).toBe(false);

  service.fails = true;
  await memorySwitch.click();
  await expect(page.getByTestId('memory-action-failed')).toBeVisible();
  await expect(memorySwitch).not.toBeChecked();
});

test('while memory is off for everybody, only words that are there are shown', async ({ page }) => {
  await fakeMemory(page, [coffee], false);
  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  await expect(page.getByTestId('memory-word')).toHaveText('кофе');
  await expect(page.getByTestId('memory-switch')).toHaveCount(0);
  await page.getByTestId('memory-delete-word').click();
  await expect(page.getByTestId('memory')).toHaveCount(0);
});

test('open settings on a phone, right to left, fit the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await fakeMemory(page, [
    coffee,
    { ...tea, word: 'достопримечательность и ещё очень-очень длинное выражение' },
  ]);
  await page.addInitScript(() => localStorage.setItem('locale', 'he'));
  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  await expect(page.getByTestId('memory-word')).toHaveCount(2);
  const overflow = await page
    .getByTestId('site-settings-panel')
    .evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  expect(overflow).toBe(0);
});

test('a word remembered while the settings are open appears there', async ({ page }) => {
  const service = await fakeMemory(page, []);
  await onStart(page, (route) => {
    service.memory.known_words = [coffee];
    return route.fulfill(
      streamed({ ...firstTurn, remembered: { known_words: [coffee], forgotten: [] } }),
    );
  });
  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  await expect(page.getByTestId('memory-empty')).toBeVisible();
  await page.getByTestId('chat-input').fill('I know кофе');
  await page.getByTestId('chat-input').press('Enter');
  await expect(page.getByTestId('memory-word')).toHaveText('кофе');
});

test('a word kept out because it is known is explained, instead of a reply that says it was added', async ({
  page,
}) => {
  await onStart(page, (route) =>
    route.fulfill(
      streamed({
        ...firstTurn,
        message: 'I added кофе.',
        words: [],
        added: [],
        already_known: ['кофе'],
      }),
    ),
  );
  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('what do people drink in the morning?');
  await page.getByTestId('chat-input').press('Enter');
  await expect(page.getByTestId('already-known')).toContainText('you already know: кофе');
  await expect(page.getByTestId('reply-text')).toHaveCount(0);
});

test('a reply that added other words keeps its text beside that explanation', async ({ page }) => {
  await onStart(page, (route) =>
    route.fulfill(streamed({ ...firstTurn, already_known: ['кофе'] })),
  );
  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('a visit to the doctor');
  await page.getByTestId('chat-input').press('Enter');
  await expect(page.getByTestId('already-known')).toContainText('кофе');
  await expect(page.getByTestId('reply-text')).toBeVisible();
});
