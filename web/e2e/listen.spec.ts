import { Page, expect, test } from '@playwright/test';
import {
  conversationId,
  fakeCatalog,
  firstTurn,
  onStart,
  streamed,
  savedConversation,
  signIn,
} from './fixtures';

/** A fake speechSynthesis with the given voices, which records what it was asked to read. */
async function fakeVoices(page: Page, langs: string[]) {
  await page.addInitScript((langs) => {
    const spoken: { text: string; lang: string }[] = [];
    (window as unknown as { spoken: typeof spoken }).spoken = spoken;
    const voices = langs.map((lang) => ({ lang, name: lang, localService: true, default: false }));
    const synth = Object.assign(new EventTarget(), {
      getVoices: () => voices,
      cancel: () => undefined,
      speak: (utterance: SpeechSynthesisUtterance) => {
        spoken.push({ text: utterance.text, lang: utterance.lang });
        setTimeout(() => utterance.onend?.(new Event('end') as SpeechSynthesisEvent), 50);
      },
    });
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
    // A real utterance accepts only the browser's own voices, so the fake voices need a fake utterance.
    class FakeUtterance {
      voice: unknown = null;
      lang = '';
      rate = 1;
      onend: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      constructor(public text: string) {}
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FakeUtterance });
  }, langs);
}

async function openList(page: Page) {
  await fakeCatalog(page);
  await signIn(page);
  await onStart(page, (route) => route.fulfill(streamed(firstTurn)));
  await page.route(`**/api/conversations/${conversationId}`, (route) =>
    route.fulfill({ json: savedConversation }),
  );
  await page.goto('/chat');
  await page.getByTestId('chat-input').fill('I need to see a doctor');
  await page.getByTestId('chat-input').press('Enter');
  await expect(page.getByTestId('word')).toHaveCount(2);
}

test('reads a word aloud in the target language', async ({ page }) => {
  await fakeVoices(page, ['en-US', 'ru-RU']);
  await openList(page);

  await page.getByTestId('listen').first().click();
  const spoken = await page.evaluate(() => (window as unknown as { spoken: unknown[] }).spoken);
  expect(spoken).toEqual([{ text: 'врач', lang: 'ru-RU' }]);
});

test('shows no Listen button when the browser has no voice for the language', async ({ page }) => {
  await fakeVoices(page, ['en-US']);
  await openList(page);

  await expect(page.getByTestId('listen')).toHaveCount(0);
});
