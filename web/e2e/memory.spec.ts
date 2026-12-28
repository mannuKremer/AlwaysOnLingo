import { Page, expect, test } from '@playwright/test';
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
