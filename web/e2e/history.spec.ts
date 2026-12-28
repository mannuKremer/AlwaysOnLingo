import { expect, test } from '@playwright/test';
import {
  conversationId,
  fakeCatalog,
  fakeHistory,
  firstTurn,
  onStart,
  streamed,
  pastConversations,
  savedConversation,
  signIn,
} from './fixtures';

const caffe = pastConversations[1];

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
  await fakeHistory(page, pastConversations);
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: savedConversation })
      : route.fallback(),
  );
  await page.route(`**/api/conversations/${caffe.id}`, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: {
            id: caffe.id,
            title: caffe.title,
            target: 'it',
            helper: 'en',
            messages: [
              {
                role: 'user',
                text: 'Ordering at a bar in Rome',
                added: [],
                removed: [],
                comparisons: [],
              },
              {
                role: 'assistant',
                text: 'Words for the bar',
                added: ['caffè'],
                removed: [],
                comparisons: [],
              },
            ],
            words: [
              {
                word: 'caffè',
                translation: 'coffee',
                transliteration: null,
                level: 1,
                reason: 'What you order',
                concept_id: 'coffee',
                verified: true,
              },
            ],
            known: [],
          },
        })
      : route.fallback(),
  );
});

test('the list shows the conversations grouped by date', async ({ page }) => {
  await page.goto('/chat');

  const column = page.getByTestId('history-column');
  await expect(column.getByTestId('history-group-title')).toHaveText([
    'Today',
    'Yesterday',
    'Previous 7 days',
    'Older',
  ]);
  await expect(column.getByTestId('history-title')).toHaveText([
    'A visit to the doctor',
    'Un caffè a Roma',
    /^Conversation from /,
    'Job interview',
  ]);
  await expect(column.getByTestId('history-track').first()).toHaveText('ru → he');

  // The column folds away and comes back, and remembers it.
  await page.getByTestId('history-toggle').click();
  await expect(column).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('history-column')).toHaveCount(0);
  await page.getByTestId('history-toggle').click();
  await expect(page.getByTestId('history-column')).toBeVisible();
});

test('opening a conversation shows it and switches the languages to its own', async ({ page }) => {
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('settings-button')).toContainText('Russian from Hebrew');
  await expect(page.locator('[data-testid=history-row][data-active]')).toContainText(
    'A visit to the doctor',
  );

  await page.getByTestId('history-open').filter({ hasText: 'Un caffè a Roma' }).click();

  await expect(page).toHaveURL(new RegExp(`/conversations/${caffe.id}$`));
  await expect(page.getByTestId('conversation-title')).toHaveText('Un caffè a Roma');
  await expect(page.getByTestId('word')).toHaveText(['caffè']);
  await expect(page.getByTestId('settings-button')).toContainText('Italian from English');
  await expect(page.locator('[data-testid=history-row][data-active]')).toContainText(
    'Un caffè a Roma',
  );
});

test('a conversation is renamed in place', async ({ page }) => {
  let renamed: unknown;
  await page.route(`**/api/conversations/${caffe.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    renamed = route.request().postDataJSON();
    await route.fulfill({ json: { ...caffe, title: 'Coffee in Rome' } });
  });
  await page.goto('/chat');

  const row = page.locator(`[data-testid=history-row][data-id="${caffe.id}"]`);
  await row.hover();
  await row.getByTestId('history-actions').click();
  await page.getByTestId('history-rename').click();
  const input = page.getByTestId('history-rename-input');
  await expect(input).toBeFocused();
  await input.fill('  Coffee in Rome ');
  await input.press('Enter');

  await expect(row.getByTestId('history-title')).toHaveText('Coffee in Rome');
  expect(renamed).toEqual({ title: 'Coffee in Rome' });
});

test('deleting the open conversation asks first and starts a new chat', async ({ page }) => {
  let deleted = false;
  await page.route(`**/api/conversations/${conversationId}`, (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    deleted = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('word')).toHaveText(['врач', 'аптека']);

  const row = page.locator(`[data-testid=history-row][data-id="${conversationId}"]`);
  await row.getByTestId('history-actions').click();
  await page.getByTestId('history-delete').click();
  await expect(row.getByTestId('history-confirm')).toContainText('stay in Memory');
  await row.getByTestId('history-cancel-delete').click();
  expect(deleted).toBe(false);

  await row.getByTestId('history-actions').click();
  await page.getByTestId('history-delete').click();
  await row.getByTestId('history-confirm-delete').click();

  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole('heading', { name: 'What do you need words for?' })).toBeVisible();
  await expect(page.getByTestId('history-title')).not.toContainText(['A visit to the doctor']);
  expect(deleted).toBe(true);
});

test('the search filters by title, ignoring case and accents', async ({ page }) => {
  await page.goto('/chat');
  await page.getByTestId('history-search').fill('CAFFE');
  await expect(page.getByTestId('history-title')).toHaveText(['Un caffè a Roma']);
  await page.getByTestId('history-search').fill('nothing like this');
  await expect(page.getByTestId('history-no-match')).toBeVisible();
});

test('a new conversation appears at the top after its first answer', async ({ page }) => {
  let started = false;
  await page.route('**/api/conversations', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: started
            ? [{ ...pastConversations[0], id: 'new-one', title: 'Renting a flat' }]
            : pastConversations.slice(1),
        })
      : route.fallback(),
  );
  await onStart(page, (route) => {
    started = true;
    return route.fulfill(
      streamed({ ...firstTurn, conversation_id: 'new-one', title: 'Renting a flat' }),
    );
  });
  await page.route('**/api/conversations/new-one', (route) =>
    route.fulfill({ json: { ...savedConversation, id: 'new-one', title: 'Renting a flat' } }),
  );

  await page.goto('/chat');
  await expect(page.getByTestId('history-title').first()).toHaveText('Un caffè a Roma');
  await page.getByTestId('chat-input').fill('Renting a flat');
  await page.getByTestId('chat-input').press('Enter');

  await expect(page.getByTestId('history-title').first()).toHaveText('Renting a flat');
  await expect(page.getByTestId('conversation-title')).toHaveText('Renting a flat');
});

test('on a phone the conversations open in a drawer from the chat page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/chat');
  await expect(page.getByTestId('history-column')).toBeHidden();

  await page.getByTestId('history-toggle').click();
  const drawer = page.getByTestId('history-drawer');
  await expect(drawer.getByTestId('history-title')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  await page.getByTestId('history-toggle').click();
  await drawer.getByTestId('history-open').filter({ hasText: 'A visit to the doctor' }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/conversations/${conversationId}$`));
  // The conversation tab first, with what the latest reply added counted on the List tab.
  await expect(page.getByTestId('user-message').first()).toBeVisible();
  await expect(page.getByTestId('tab-list-new')).toHaveText('+1');
  await page.getByTestId('tab-list').click();
  await expect(page.getByTestId('word')).toHaveText(['врач', 'аптека']);
  await expect(page.getByTestId('tab-list-new')).toHaveCount(0);
});

test('in Hebrew the column sits on the right', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('locale', 'he'));
  await page.goto('/chat');
  const column = page.getByTestId('history-column');
  await expect(column).toBeVisible();
  const box = await column.boundingBox();
  const width = page.viewportSize()!.width;
  expect(box!.x + box!.width).toBeGreaterThan(width - 2);
  await expect(page.getByTestId('history-group-title').first()).toHaveText('היום');
});
