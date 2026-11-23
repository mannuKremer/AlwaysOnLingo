import { Page, expect, test } from '@playwright/test';
import { conversationId, fakeCatalog, fakeHistory, savedConversation, signIn } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await fakeCatalog(page);
  await signIn(page);
  await fakeHistory(page);
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );
});

const width = async (page: Page, testId: string) =>
  (await page.getByTestId(testId).boundingBox())!.width;

/** Drags a handle `delta` pixels to the right (negative: to the left). */
async function drag(page: Page, testId: string, delta: number): Promise<void> {
  const box = (await page.getByTestId(testId).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta / 2, y, { steps: 4 });
  await page.mouse.move(x + delta, y, { steps: 4 });
  await page.mouse.up();
}

test('the conversations column and the list are resized by dragging, and keep it', async ({
  page,
}) => {
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('list-panel')).toBeVisible();

  // At first the conversation and the list are equally wide.
  const chat = await width(page, 'chat-pane');
  expect(Math.abs(chat - (await width(page, 'list-panel')))).toBeLessThan(2);

  const column = await width(page, 'history-column');
  await drag(page, 'history-resize', 60);
  expect(await width(page, 'history-column')).toBeCloseTo(column + 60, -1);

  // Dragging the list's handle left widens the list.
  const list = await width(page, 'list-panel');
  await drag(page, 'list-resize', -100);
  expect(await width(page, 'list-panel')).toBeCloseTo(list + 100, -1);

  await page.reload();
  await expect(page.getByTestId('list-panel')).toBeVisible();
  expect(await width(page, 'history-column')).toBeCloseTo(column + 60, -1);
  expect(await width(page, 'list-panel')).toBeCloseTo(list + 100, -1);

  // A double click gives back the original width.
  await page.getByTestId('list-resize').dblclick();
  expect(
    Math.abs((await width(page, 'chat-pane')) - (await width(page, 'list-panel'))),
  ).toBeLessThan(2);
});

test('the column never goes below its minimum, and the keyboard moves the handle too', async ({
  page,
}) => {
  await page.goto(`/conversations/${conversationId}`);
  const handle = page.getByTestId('history-resize');
  await expect(handle).toHaveAttribute('role', 'separator');

  await drag(page, 'history-resize', -400);
  expect(await width(page, 'history-column')).toBeCloseTo(224, -1);

  await handle.focus();
  await handle.press('ArrowRight');
  expect(await width(page, 'history-column')).toBeCloseTo(248, -1);
  await expect(handle).toHaveAttribute('aria-valuenow', '248');
  await handle.press('End');
  expect(await width(page, 'history-column')).toBeCloseTo(448, -1);
});

test('in Hebrew dragging towards the middle widens the column on the right', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('locale', 'he'));
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('history-column')).toBeVisible();

  const column = await width(page, 'history-column');
  await drag(page, 'history-resize', -60);
  expect(await width(page, 'history-column')).toBeCloseTo(column + 60, -1);
});

test('on a phone there is nothing to drag', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/conversations/${conversationId}`);
  await expect(page.getByTestId('conversation-title')).toBeVisible();
  await expect(page.getByTestId('history-resize')).toBeHidden();
  await expect(page.getByTestId('list-resize')).toBeHidden();
});
