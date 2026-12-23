import { Page, expect, test } from '@playwright/test';
import {
  conversationId,
  fakeCatalog,
  firstTurn,
  onStart,
  savedConversation,
  signIn,
  streamed,
} from './fixtures';

// A browser with a pretend microphone that beeps, and a user who allows it.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

/** Remembers the microphone the page opened, to see whether it was turned off. */
async function watchMicrophone(page: Page) {
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices;
    const open = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      (window as unknown as { microphone: MediaStream }).microphone = stream;
      return stream;
    };
  });
}

const microphoneIsOff = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { microphone: MediaStream }).microphone
      .getTracks()
      .every((track) => track.readyState === 'ended'),
  );

async function openCreate(page: Page) {
  await fakeCatalog(page);
  await signIn(page);
  await watchMicrophone(page);
  await page.goto('/chat');
  await expect(page.getByTestId('dictate-button')).toBeVisible();
}

/** From the first tap to the second, long enough to count as speech. */
async function dictate(page: Page) {
  await page.getByTestId('dictate-button').click();
  await expect(page.getByTestId('dictate-stop')).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByTestId('dictate-stop').click();
}

test('dictated words are added after the text, and nothing is sent', async ({ page }) => {
  await openCreate(page);
  let form = '';
  await page.route('**/api/transcriptions', async (route) => {
    form = route.request().postDataBuffer()?.toString('latin1') ?? '';
    await route.fulfill({ json: { text: 'at the airport' } });
  });
  await page.getByTestId('chat-input').fill('Words for');

  await dictate(page);

  await expect(page.getByTestId('chat-input')).toHaveValue('Words for at the airport');
  await expect(page.getByTestId('user-message')).toHaveCount(0);
  expect(form).toContain('name="audio"');
  expect(form).toContain('Content-Type: audio/webm');
  for (const field of ['target', 'helper', 'locale']) {
    expect(form).toContain(`name="${field}"`);
  }
  expect(await microphoneIsOff(page)).toBe(true);
});

test('a dictated message is sent like a typed one, with Send', async ({ page }) => {
  await openCreate(page);
  await page.route('**/api/transcriptions', (route) =>
    route.fulfill({ json: { text: 'I need to see a doctor' } }),
  );
  await onStart(page, (route) => route.fulfill(streamed(firstTurn)));
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );

  await dictate(page);
  await expect(page.getByTestId('chat-input')).toHaveValue('I need to see a doctor');
  await page.getByTestId('send-button').click();

  await expect(page.getByTestId('user-message')).toHaveText('I need to see a doctor');
  await expect(page.getByTestId('word')).toHaveCount(2);
  await expect(page.getByTestId('chat-input')).toHaveValue('');
});

test('what was typed while the text was on its way stays', async ({ page }) => {
  await openCreate(page);
  let answer = () => {};
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/transcriptions', async (route) => {
    await asked;
    await route.fulfill({ json: { text: 'dictated' } });
  });

  await dictate(page);
  await expect(page.getByTestId('dictation-message')).toContainText('Writing');
  await page.getByTestId('chat-input').fill('typed\n');
  answer();

  await expect(page.getByTestId('chat-input')).toHaveValue('typed\ndictated');
});

test('each failure says what happened, and the box still works', async ({ page }) => {
  await openCreate(page);
  const message = page.getByTestId('dictation-message');
  await page.route('**/api/transcriptions', (route) => route.fulfill({ json: { text: '' } }));
  await dictate(page);
  await expect(message).toContainText('Nothing was heard');

  await page.route('**/api/transcriptions', (route) =>
    route.fulfill({ status: 503, json: { detail: 'no', problem: 'failed' } }),
  );
  await dictate(page);
  await expect(message).toContainText('did not work');

  await page.route('**/api/transcriptions', (route) =>
    route.fulfill({ status: 429, headers: { 'Retry-After': '3600' }, json: { detail: 'no' } }),
  );
  await dictate(page);
  await expect(message).toContainText('More at');

  await page.getByTestId('chat-input').fill('typed');
  await expect(page.getByTestId('send-button')).toBeEnabled();
});

test('a refused microphone is explained', async ({ page }) => {
  await openCreate(page);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.getByTestId('dictate-button').click();
  await expect(page.getByTestId('dictation-message')).toContainText('blocked');
});

test('leaving turns the microphone off and throws the recording away', async ({ page }) => {
  await openCreate(page);
  let sent = 0;
  await page.route('**/api/transcriptions', (route) => {
    sent++;
    return route.fulfill({ json: { text: 'late' } });
  });
  await onStart(page, (route) => route.fulfill(streamed(firstTurn)));
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );

  // The first answer gives the new chat its address; the dictation of the next message goes on.
  await page.getByTestId('chat-input').fill('I need to see a doctor');
  await page.getByTestId('dictate-button').click();
  await expect(page.getByTestId('dictate-stop')).toBeVisible();
  await page.getByTestId('chat-input').press('Enter');
  await expect(page).toHaveURL(new RegExp(conversationId));
  await expect(page.getByTestId('dictate-stop')).toBeVisible();

  // Another conversation drops it.
  await page.getByTestId('new-chat').or(page.getByTestId('history-new-chat')).first().click();
  await expect(page.getByTestId('dictate-button')).toBeVisible();
  await expect.poll(() => microphoneIsOff(page)).toBe(true);

  // And so does another page.
  await page.getByTestId('dictate-button').click();
  await expect(page.getByTestId('dictate-stop')).toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, '', '/privacy');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByTestId('dictate-stop')).toHaveCount(0);
  await expect.poll(() => microphoneIsOff(page)).toBe(true);
  expect(sent).toBe(0);
});

test('the keyboard is enough', async ({ page }) => {
  await openCreate(page);
  await page.route('**/api/transcriptions', (route) => route.fulfill({ json: { text: 'ciao' } }));
  await page.getByTestId('chat-input').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('dictate-button')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dictate-stop')).toBeFocused();
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('chat-input')).toHaveValue('ciao');
  await expect(page.getByTestId('dictate-button')).toBeFocused();
});

test('there is no microphone where the browser cannot record', async ({ page }) => {
  await fakeCatalog(page);
  await signIn(page);
  await page.addInitScript(() => Reflect.deleteProperty(window, 'MediaRecorder'));
  await page.goto('/chat');
  await expect(page.getByTestId('send-button')).toBeVisible();
  await expect(page.getByTestId('dictate-button')).toHaveCount(0);
});
