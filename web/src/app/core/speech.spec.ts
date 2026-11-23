import { describe, expect, it } from 'vitest';
import { VoiceInfo, pickVoice } from './speech';

const voice = (lang: string, localService = true, isDefault = false): VoiceInfo => ({
  lang,
  localService,
  default: isDefault,
});

describe('pickVoice', () => {
  it('prefers the exact locale', () => {
    const voices = [voice('ru-UA'), voice('ru-RU')];
    expect(pickVoice(voices, 'ru-RU')?.lang).toBe('ru-RU');
  });

  it('falls back to another voice of the same language', () => {
    expect(pickVoice([voice('en-GB'), voice('it-IT')], 'en-US')?.lang).toBe('en-GB');
  });

  it('has no voice for a language the browser cannot read', () => {
    expect(pickVoice([voice('en-US'), voice('it-IT')], 'he-IL')).toBeUndefined();
  });

  it('ignores case and underscores', () => {
    expect(pickVoice([voice('he_il')], 'he-IL')?.lang).toBe('he_il');
  });

  it('prefers a voice on the device, then the default one', () => {
    const voices = [voice('it-IT', false), voice('it-IT', true, false), voice('it-IT', true, true)];
    expect(pickVoice(voices, 'it-IT')).toBe(voices[2]);
  });
});
