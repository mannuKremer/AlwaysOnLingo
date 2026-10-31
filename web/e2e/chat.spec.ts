import { expect, test } from '@playwright/test';
import { fakeCatalog, signIn, suggestion } from './fixtures';

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
});

test('sends a message with the settings and shows the words as cards', async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  let authorization: string | null = null;
  await page.route('**/api/suggest', async (route) => {
    body = route.request().postDataJSON();
    authorization = await route.request().headerValue('authorization');
    await route.fulfill({ json: suggestion });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What do you need words for?' })).toBeVisible();
  await expect(page.getByTestId('settings-button')).toContainText('Russian from Hebrew');

  await page.getByTestId('settings-button').click();
  await page.getByTestId('level-1').click();
  await page.keyboard.press('Escape');

  await page.getByTestId('chat-input').fill('I need to see a doctor, I have a fever');
  await page.getByTestId('chat-input').press('Enter');

  await expect(page.getByTestId('user-message')).toHaveText(
    'I need to see a doctor, I have a fever',
  );
  await expect(page.getByTestId('word')).toHaveText(['врач', 'температура']);
  await expect(page.getByTestId('translation').first()).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('word').first()).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('reply-words')).toContainText('1 from the catalog, 1 generated');
  expect(body).toMatchObject({ target: 'ru', helper: 'he', level: 1 });
  expect(authorization).toMatch(/^Bearer eyJ/);
});

test('explains a busy service', async ({ page }) => {
  await page.route('**/api/suggest', (route) =>
    route.fulfill({ status: 503, json: { detail: 'busy' } }),
  );

  await page.goto('/');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('reply-error')).toContainText('busy');
});

test('says when the daily quota renews', async ({ page }) => {
  await page.route('**/api/suggest', (route) =>
    route.fulfill({
      status: 429,
      headers: { 'Retry-After': '3600' },
      json: { detail: 'Your daily limit is reached.' },
    }),
  );

  await page.goto('/');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('reply-error')).toContainText("You have used today's requests");
});

test('goes to the sign in page when the service no longer accepts the session', async ({
  page,
}) => {
  await page.route('**/api/suggest', (route) => route.fulfill({ status: 401, json: {} }));

  await page.goto('/');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByTestId('sign-in-refused')).toBeVisible();
});
