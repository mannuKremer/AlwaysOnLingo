import { expect, test } from '@playwright/test';
import { fakeCatalog, signIn } from './fixtures';

const palette = {
  paper: '#fbf3e4',
  surface: '#ffffff',
  line: '#e6dcc5',
  ink: '#3b2614',
  muted: '#7a5c3e',
  accent: '#8c4a12',
  accent_soft: '#fbf1d9',
  magenta: '#9a3a04',
  on_accent: '#ffffff',
  mint: '#1f8364',
  ember: '#c55017',
  edge: '#a8876a',
};

const falafel = {
  look: {
    name: 'Falafel stand',
    light: palette,
    dark: { ...palette, paper: '#1e140b', ink: '#f6e7cf', on_accent: '#000000' },
    pattern: 'bubbles',
    motif: '🧆',
    corners: 'round',
  },
  message: 'Golden brown, parsley green and bubbles of oil.',
  adjusted: [],
  model: 'fake',
};

const paper = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-paper').trim(),
  );

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
  await page.addInitScript(() => document.documentElement.classList.remove('dark'));
});

test('designs a look from a description, keeps it after a reload, and goes back', async ({
  page,
}) => {
  let body: Record<string, unknown> | undefined;
  await page.route('**/api/look', async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ json: falafel });
  });

  await page.goto('/chat');
  const original = await paper(page);
  await page.getByTestId('look-button').click();
  await expect(page.getByTestId('look-example')).toHaveCount(3);

  await page.getByTestId('look-input').fill('falafel jumping in deep oil');
  await page.getByTestId('look-input').press('Enter');

  await expect(page.getByTestId('look-reply')).toHaveText(falafel.message);
  expect(body).toMatchObject({ text: 'falafel jumping in deep oil', current: null, locale: 'en' });
  await expect.poll(() => paper(page)).toBe('#fbf3e4');

  await page.getByTestId('look-done').click();
  await page.reload();
  await expect.poll(() => paper(page)).toBe('#fbf3e4');

  await page.getByTestId('look-button').click();
  await page.getByTestId('look-default').click();
  await expect.poll(() => paper(page)).toBe(original);
  await page.getByTestId('look-undo').click();
  await expect.poll(() => paper(page)).toBe('#fbf3e4');
});

test('explains a busy designer and keeps the look', async ({ page }) => {
  await page.route('**/api/look', (route) =>
    route.fulfill({ status: 503, json: { detail: 'busy' } }),
  );

  await page.goto('/chat');
  const original = await paper(page);
  await page.getByTestId('look-button').click();
  await page.getByTestId('look-example').first().click();

  await expect(page.getByTestId('look-error')).toContainText('busy');
  expect(await paper(page)).toBe(original);
});
