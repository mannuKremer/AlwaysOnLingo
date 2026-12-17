import { expect, test } from '@playwright/test';
import {
  conversationId,
  fakeCatalog,
  fakeHistory,
  fakeLists,
  pastConversations,
  savedConversation,
  signIn,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
  await fakeHistory(page, pastConversations);
  await fakeLists(page);
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: savedConversation })
      : route.fallback(),
  );
});

test('the top bar has the sections, and the chat keeps its own controls', async ({ page }) => {
  await page.goto('/chat');

  await expect(page.getByTestId('tab-create')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('tab-lists')).not.toHaveAttribute('aria-current');
  // The conversations and New chat belong to the chat page, not to the site's bar.
  await expect(page.locator('header').getByTestId('history-toggle')).toHaveCount(0);
  await expect(page.locator('header').getByTestId('new-chat')).toHaveCount(0);
  await expect(page.getByTestId('history-toggle')).toBeVisible();
});

test('My lists is a section of its own, and Create comes back to the open conversation', async ({
  page,
}) => {
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('conversation-title')).toBeVisible();

  await page.getByTestId('tab-lists').click();
  await expect(page).toHaveURL(/\/lists$/);
  await expect(page.getByTestId('tab-lists')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('lists-empty')).toBeVisible();
  await expect(page.getByTestId('history-column')).toHaveCount(0);

  await page.getByTestId('tab-create').click();
  await expect(page).toHaveURL(new RegExp(`/conversations/${conversationId}$`));
});

test('on a phone the sections fit in the top bar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/home');

  const header = page.locator('header');
  // The logo is Home there, so the Home tab steps aside.
  await expect(page.getByTestId('tab-home')).toBeHidden();
  await expect(page.getByTestId('tab-lists')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('account-menu')).toBeInViewport();
  const width = await header.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(width).toBe(0);
});

test('Home is where a signed in user lands, with their own conversations', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('tab-home')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('home-preview')).toBeVisible();
  await expect(page.getByTestId('home-word')).toBeVisible();
  await expect(page.getByTestId('home-conversation')).toHaveCount(4);

  await page.getByTestId('home-conversation').first().click();
  await expect(page).toHaveURL(new RegExp(`/conversations/${conversationId}$`));
  // The logo leads Home from anywhere.
  await page.locator('header a').first().click();
  await expect(page).toHaveURL(/\/home$/);
});

test('Home and My lists end with a link to the privacy page; the chat has no footer', async ({
  page,
}) => {
  await page.goto('/home');
  await page.getByTestId('footer-privacy').click();
  await expect(page).toHaveURL(/\/privacy$/);

  await page.goto('/lists');
  await expect(page.getByTestId('footer-privacy')).toBeVisible();

  await page.goto('/chat');
  await expect(page.getByTestId('site-footer')).toHaveCount(0);
});
