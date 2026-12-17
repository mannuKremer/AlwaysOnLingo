import { expect, test } from '@playwright/test';
import {
  conversationId,
  fakeCatalog,
  fakeHistory,
  fakeLists,
  pastConversations,
  savedConversation,
  savedLists,
  signIn,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
  await fakeHistory(page, pastConversations);
});

/** GET /conversations/:id answers with the saved conversation, as `savedList` says it was saved. */
async function openConversation(
  page: import('@playwright/test').Page,
  savedList: { id: string; up_to_date: boolean } | null,
): Promise<void> {
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: { ...savedConversation, saved_list: savedList } }),
  );
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('conversation-title')).toBeVisible();
}

test('Save list copies the conversation to My lists', async ({ page }) => {
  let body: unknown;
  await page.route('**/api/lists', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { ...savedLists[0], words: [] } });
  });
  await openConversation(page, null);

  const save = page.getByTestId('save-list');
  await expect(save).toHaveAttribute('data-state', 'unsaved');
  await page.getByTestId('save-list-button').click();

  // The service reads the words from the conversation itself: the page sends only its id.
  expect(body).toEqual({ conversation_id: conversationId });
  await expect(save).toHaveAttribute('data-state', 'saved');
  await expect(page.getByTestId('save-list-saved')).toHaveAttribute('href', '/lists');
});

test('a list that changed since it was saved can be saved again', async ({ page }) => {
  await openConversation(page, { id: 'list-doctor', up_to_date: false });

  await expect(page.getByTestId('save-list')).toHaveAttribute('data-state', 'changed');
  await expect(page.getByTestId('save-list-changed')).toBeVisible();
});

test('a failed save says so and can be tried again', async ({ page }) => {
  await page.route('**/api/lists', (route) => route.fulfill({ status: 503, json: {} }));
  await openConversation(page, null);

  await page.getByTestId('save-list-button').click();
  await expect(page.getByTestId('save-list-failed')).toBeVisible();
  await expect(page.getByTestId('save-list-button')).toBeEnabled();
});

test('My lists shows the saved lists, moves the Lock Screen and deletes', async ({ page }) => {
  await fakeLists(page, savedLists);
  const changes: unknown[] = [];
  await page.route('**/api/lists/list-cafe', (route) => {
    changes.push([route.request().method(), route.request().postDataJSON()]);
    return route.request().method() === 'DELETE'
      ? route.fulfill({ status: 204 })
      : route.fulfill({ json: { ...savedLists[1], on_lock_screen: true, words: [] } });
  });
  await page.goto('/lists');

  const cards = page.getByTestId('list-card');
  await expect(cards).toHaveCount(2);
  await expect(page.getByTestId('lists-phone-note')).toBeVisible();
  await expect(cards.nth(0).getByTestId('list-on-lock-screen')).toBeVisible();
  await expect(cards.nth(0).getByTestId('list-open-conversation')).toHaveAttribute(
    'href',
    `/conversations/${conversationId}`,
  );
  // Its conversation was deleted: the list stays, without the link.
  await expect(cards.nth(1).getByTestId('list-open-conversation')).toHaveCount(0);

  // One list on the Lock Screen at a time.
  await cards.nth(1).getByTestId('list-show-on-lock-screen').click();
  await expect(cards.nth(1).getByTestId('list-on-lock-screen')).toBeVisible();
  await expect(page.getByTestId('list-on-lock-screen')).toHaveCount(1);

  // Delete asks once more before it deletes.
  await cards.nth(1).getByTestId('list-delete').click();
  await cards.nth(1).getByTestId('list-delete-confirm').click();
  await expect(cards).toHaveCount(1);
  expect(changes).toEqual([
    ['PATCH', { on_lock_screen: true }],
    ['DELETE', null],
  ]);
});

test('My lists without lists says how to make one', async ({ page }) => {
  await fakeLists(page, []);
  await page.goto('/lists');

  await expect(page.getByTestId('lists-empty')).toBeVisible();
  await expect(page.getByTestId('list-card')).toHaveCount(0);
});

test('My lists says when the lists could not be loaded', async ({ page }) => {
  await page.route('**/api/lists', (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto('/lists');

  await expect(page.getByTestId('lists-failed')).toBeVisible();
});
