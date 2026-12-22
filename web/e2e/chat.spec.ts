import { expect, test } from '@playwright/test';
import {
  conversationId,
  fakeCatalog,
  firstTurn,
  onStart,
  streamed,
  savedConversation,
  secondTurn,
  signIn,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
});

test('on a phone the conversation and the list are two tabs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await onStart(page, (route) => route.fulfill(streamed(firstTurn)));
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );

  await page.goto('/chat');
  await expect(page.getByTestId('history-column')).toBeHidden();
  await page.getByTestId('chat-input').fill('I need to see a doctor');
  await page.getByTestId('chat-input').press('Enter');

  await expect(page.getByTestId('reply-text')).toBeVisible();
  await expect(page.getByTestId('list-panel')).toBeHidden();
  await page.getByTestId('tab-list').click();
  await expect(page.getByTestId('list-panel').getByTestId('word')).toHaveText([
    'врач',
    'температура',
  ]);
  await expect(page.getByTestId('chat-pane')).toBeHidden();
  await page.getByTestId('tab-chat').click();
  await expect(page.getByTestId('chat-input')).toBeVisible();
});

test('a conversation refines its list and survives a reload at /conversations/:id', async ({
  page,
}) => {
  let first: Record<string, unknown> | undefined;
  let second: Record<string, unknown> | undefined;
  let authorization: string | null = null;
  await onStart(page, async (route) => {
    first = route.request().postDataJSON();
    authorization = await route.request().headerValue('authorization');
    await route.fulfill(streamed(firstTurn));
  });
  await page.route(`**/api/conversations/${conversationId}/runs`, async (route) => {
    second = route.request().postDataJSON();
    await route.fulfill(streamed(secondTurn));
  });
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );

  await page.goto('/chat');
  await expect(page.getByRole('heading', { name: 'What do you need words for?' })).toBeVisible();
  await expect(page.getByTestId('settings-button')).toContainText('Russian from Hebrew');

  await page.getByTestId('settings-button').click();
  await page.getByTestId('level-1').click();
  await page.keyboard.press('Escape');

  await page.getByTestId('chat-input').fill('I need to see a doctor, I have a fever');
  await page.getByTestId('chat-input').press('Enter');

  await expect(page).toHaveURL(new RegExp(`/conversations/${conversationId}$`));
  await expect(page.getByTestId('conversation-title')).toHaveText('A visit to the doctor');
  await expect(page.getByTestId('reply-text')).toHaveText('Words for a visit to the doctor');
  await expect(page.getByTestId('word')).toHaveText(['врач', 'температура']);
  await expect(page.getByTestId('translation').first()).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('word').first()).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('reply-words-summary')).toContainText(
    '1 from the catalog, checked',
  );
  await expect(page.getByTestId('reply-words-summary')).toContainText(
    '1 suggested by the model, not checked yet',
  );
  expect(first?.['forwardedProps']).toMatchObject({ target: 'ru', helper: 'he', level: 1 });
  expect(authorization).toMatch(/^Bearer eyJ/);

  await page.getByTestId('chat-input').fill('I know температура');
  await page.getByTestId('chat-input').press('Enter');

  await expect(page.getByTestId('reply-text').last()).toHaveText('Swapped one word');
  await expect(page.getByTestId('removed-word')).toHaveText('−температура');
  await expect(page.getByTestId('added-word').last()).toHaveText('+аптека');
  // The list is drawn once, in its own panel.
  await expect(page.getByTestId('reply-words')).toHaveCount(1);
  await expect(page.getByTestId('word')).toHaveText(['врач', 'аптека']);
  // The list marks what the latest reply changed.
  await expect(page.locator('[data-new]')).toContainText('аптека');
  await expect(page.getByTestId('left-word')).toHaveText('температура');
  expect(second?.['forwardedProps']).toEqual({ level: 1, locale: 'en' });
  expect(second?.['messages']).toMatchObject([{ role: 'user', content: 'I know температура' }]);

  await page.reload();

  // The whole conversation and its list are shown side by side.
  await expect(page.getByTestId('chat-pane')).toBeVisible();
  await expect(page.getByTestId('list-panel')).toBeVisible();
  await expect(page.getByTestId('user-message')).toHaveText([
    'I need to see a doctor, I have a fever',
    'I know температура',
  ]);
  await expect(page.getByTestId('reply-text')).toHaveText([
    'Words for a visit to the doctor',
    'Swapped one word',
  ]);
  await expect(page.getByTestId('word')).toHaveText(['врач', 'аптека']);

  await page.getByTestId('history-new-chat').click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole('heading', { name: 'What do you need words for?' })).toBeVisible();
});

test("someone else's conversation is not found", async ({ page }) => {
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ status: 404, json: { detail: 'Conversation not found' } }),
  );

  await page.goto(`/conversations/${conversationId}`);

  await expect(page.getByTestId('conversation-missing')).toContainText('was not found');
  await page.getByRole('button', { name: 'Start a new conversation' }).click();
  await expect(page).toHaveURL(/\/chat$/);
});

test('explains a busy service', async ({ page }) => {
  await onStart(page, (route) => route.fulfill({ status: 503, json: { detail: 'busy' } }));

  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('reply-error')).toContainText('busy');
});

test('a broken answer is named apart, and Retry sends the same text again', async ({ page }) => {
  const sent: unknown[] = [];
  await onStart(page, async (route) => {
    sent.push(route.request().postDataJSON());
    const broken = [
      { type: 'RUN_STARTED', threadId: 't', runId: 'r' },
      { type: 'RUN_ERROR', message: 'Broken', code: 'unusable_answer' },
    ];
    await route.fulfill(
      sent.length === 1
        ? {
            contentType: 'text/event-stream',
            body: broken.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
          }
        : streamed(firstTurn),
    );
  });
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );

  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('I need to see a doctor');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('reply-error')).toContainText('say it another way');
  await page.getByTestId('reply-retry').click();

  await expect(page.getByTestId('reply-text')).toHaveText(firstTurn.message);
  await expect(page.getByTestId('reply-error')).toHaveCount(0);
  await expect(page.getByTestId('user-message')).toHaveCount(1);
  // A new run with new ids, but the same message and settings.
  const asked = sent.map((body) => {
    const { messages, forwardedProps } = body as {
      messages: { content: string }[];
      forwardedProps: unknown;
    };
    return { text: messages.at(-1)?.content, forwardedProps };
  });
  expect(asked).toHaveLength(2);
  expect(asked[1]).toEqual(asked[0]);
  expect(asked[0].text).toBe('I need to see a doctor');
});

test('offers no Retry when the daily quota is used', async ({ page }) => {
  await onStart(page, (route) => route.fulfill({ status: 429, json: { detail: 'limit' } }));

  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('reply-error')).toBeVisible();
  await expect(page.getByTestId('reply-retry')).toHaveCount(0);
});

test('says when the daily quota renews', async ({ page }) => {
  await onStart(page, (route) =>
    route.fulfill({
      status: 429,
      headers: { 'Retry-After': '3600' },
      json: { detail: 'Your daily limit is reached.' },
    }),
  );

  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('reply-error')).toContainText("You have used today's requests");
});

test('goes to the sign in page when the service no longer accepts the session', async ({
  page,
}) => {
  await onStart(page, (route) => route.fulfill({ status: 401, json: {} }));

  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('Renting an apartment');
  await page.getByTestId('send-button').click();

  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByTestId('sign-in-refused')).toBeVisible();
});

test('shows placeholder rows in the list while a reply is on its way', async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await onStart(page, async (route) => {
    await held;
    await route.fulfill(streamed(firstTurn));
  });
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );

  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('I need to see a doctor');
  await page.getByTestId('chat-input').press('Enter');

  const list = page.getByTestId('list-panel');
  await expect(list.getByTestId('word-skeleton')).toHaveCount(5);
  await expect(list.getByTestId('reply-words')).toHaveAttribute('aria-busy', 'true');

  release();
  await expect(list.getByTestId('word')).toHaveText(['врач', 'температура']);
  await expect(list.getByTestId('word-skeleton')).toHaveCount(0);
});
