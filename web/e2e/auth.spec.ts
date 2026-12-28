import { expect, test } from '@playwright/test';
import { fakeCatalog, signIn } from './fixtures';

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
});

test('a visitor who is not signed in sees the landing page and can sign in', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByTestId('landing-title')).toHaveText('Your words, everywhere.');
  await expect(page.getByTestId('new-chat')).toHaveCount(0);
  await page.getByTestId('nav-sign-in').click();

  await expect(page).toHaveURL(/\/sign-in$/);
  // `ng serve` is the development build: the local test user's form, no Google (not set up locally).
  await expect(page.getByTestId('dev-sign-in')).toBeVisible();
  await expect(page.getByTestId('google-sign-in')).toHaveCount(0);
  await expect(page.getByTestId('new-chat')).toHaveCount(0);
  await expect(page.getByTestId('account-menu')).toHaveCount(0);
});

test('an account that is not invited sees why and can switch', async ({ page }) => {
  await signIn(page, 'stranger@example.com', 403);
  await page.goto('/chat');

  await expect(page).toHaveURL(/\/not-invited$/);
  await expect(page.getByTestId('not-invited-email')).toHaveText('stranger@example.com');
  await expect(page.getByTestId('new-chat')).toHaveCount(0);

  await page.getByTestId('switch-account').click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('an invited user reaches Home and can sign out', async ({ page }) => {
  await signIn(page);
  await page.goto('/sign-in');

  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('account-menu').click();
  await expect(page.getByTestId('account-email')).toHaveText('mannu@example.com');
  await page.getByTestId('sign-out').click();

  await expect(page).toHaveURL(/\/sign-in$/);
});

test('says why when the service refuses a fresh sign in', async ({ page }) => {
  // For example a service started without SUPABASE_URL, which accepts no token.
  await signIn(page, 'mannu@example.com', 401);
  await page.goto('/chat');

  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByTestId('sign-in-refused')).toContainText('did not accept this sign in');
});

test('an account that signed in the wrong way is told to use Google', async ({ page }) => {
  await signIn(page, 'tester@example.com', 403, 'Sign in with Google');
  await page.goto('/chat');

  await expect(page).toHaveURL(/\/not-invited$/);
  await expect(page.getByRole('heading', { name: 'Sign in with Google' })).toBeVisible();
});

test('the privacy page is open to everyone, from the sign in page', async ({ page }) => {
  await fakeCatalog(page);
  await page.goto('/sign-in');
  await page.getByTestId('footer-privacy').click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();
  await expect(page.getByText('Memory: the words you tell the chat you know')).toBeVisible();
});

test('the privacy page follows the interface language', async ({ page }) => {
  await fakeCatalog(page);
  await page.addInitScript(() => localStorage.setItem('locale', 'he'));
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'פרטיות', level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('a signed in visitor who opens the landing page goes on to Home', async ({ page }) => {
  await signIn(page);
  await page.goto('/');

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('home-word')).toBeVisible();
});

test('the landing page starts a chat through the sign in page', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('landing-start').click();

  await expect(page).toHaveURL(/\/sign-in$/);
});
