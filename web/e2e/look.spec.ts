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
  await page.getByTestId('site-settings-button').click();
  await expect(page.getByTestId('look-example')).toHaveCount(3);

  await page.getByTestId('look-input').fill('falafel jumping in deep oil');
  await page.getByTestId('look-input').press('Enter');

  await expect(page.getByTestId('look-reply')).toHaveText(falafel.message);
  expect(body).toMatchObject({ text: 'falafel jumping in deep oil', current: null, locale: 'en' });
  await expect.poll(() => paper(page)).toBe('#fbf3e4');

  await page.reload();
  await expect.poll(() => paper(page)).toBe('#fbf3e4');

  await page.getByTestId('site-settings-button').click();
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
  await page.getByTestId('site-settings-button').click();
  await page.getByTestId('look-example').first().click();

  await expect(page.getByTestId('look-error')).toContainText('busy');
  expect(await paper(page)).toBe(original);
});

test('Retry asks the designer again with the same text', async ({ page }) => {
  const texts: string[] = [];
  await page.route('**/api/look', (route) => {
    texts.push(route.request().postDataJSON().text);
    return texts.length === 1
      ? route.fulfill({ status: 503, json: { detail: 'x', problem: 'unusable_answer' } })
      : route.fulfill({ json: falafel });
  });

  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  await page.getByTestId('look-example').first().click();

  await expect(page.getByTestId('look-error')).toContainText('describe it another way');
  await page.getByTestId('look-retry').click();

  await expect(page.getByTestId('look-reply')).toHaveText(falafel.message);
  await expect(page.getByTestId('look-error')).toHaveCount(0);
  expect(texts).toHaveLength(2);
  expect(texts[1]).toBe(texts[0]);
});

test('keeps designing while the settings are closed, and stays open while the page is used', async ({
  page,
}) => {
  let answer: () => void = () => undefined;
  await page.route('**/api/look', async (route) => {
    await new Promise<void>((resolve) => (answer = resolve));
    await route.fulfill({ json: falafel });
  });

  await page.goto('/chat');
  await page.getByTestId('site-settings-button').click();
  await page.getByTestId('look-input').fill('falafel jumping in deep oil');
  await page.getByTestId('look-input').press('Enter');

  // A click on the page does not close the panel.
  await page.locator('main').click({ position: { x: 10, y: 10 } });
  await expect(page.getByTestId('site-settings-panel')).toBeVisible();

  await page.getByTestId('site-settings-close').click();
  await expect(page.getByTestId('site-settings-panel')).toBeHidden();
  answer();
  await expect.poll(() => paper(page)).toBe('#fbf3e4');

  await page.getByTestId('site-settings-button').click();
  await expect(page.getByTestId('look-reply')).toHaveText(falafel.message);
  await expect(page.getByTestId('look-undo')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('site-settings-panel')).toBeHidden();
});

test('signed out visitors get theme and language, but not the look', async ({ page }) => {
  await page.context().clearCookies();
  await page.addInitScript(() => localStorage.clear());
  await page.goto('/');
  await page.getByTestId('site-settings-button').click();
  await expect(page.getByTestId('locale-picker')).toBeVisible();
  await expect(page.getByTestId('theme-dark')).toBeVisible();
  await expect(page.getByTestId('look-input')).toHaveCount(0);
});
