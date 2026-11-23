import { Injectable, inject, signal } from '@angular/core';
import { Catalog } from './catalog';

/** The part of a browser voice that choosing one needs. */
export interface VoiceInfo {
  lang: string;
  localService: boolean;
  default: boolean;
}

const normalize = (tag: string) => tag.replace('_', '-').toLowerCase();

/**
 * The voice for a speech locale (`ru-RU`): the exact locale first, then any voice of the same
 * language; within each, a voice on the device before one over the network. None when the browser
 * has no voice for the language, so a word is never read with a wrong accent.
 */
export function pickVoice<T extends VoiceInfo>(
  voices: readonly T[],
  locale: string,
): T | undefined {
  const wanted = normalize(locale);
  const language = wanted.split('-')[0];
  const rank = (voice: T) => {
    const tag = normalize(voice.lang);
    const match = tag === wanted ? 0 : tag.split('-')[0] === language ? 1 : -1;
    return match < 0 ? -1 : match * 4 + (voice.localService ? 0 : 2) + (voice.default ? 0 : 1);
  };
  return voices.filter((voice) => rank(voice) >= 0).sort((a, b) => rank(a) - rank(b))[0];
}

/**
 * Reads words aloud with the browser's own voices (Web Speech API), like Listen on the iPhone:
 * no service, no cost, and silent for a language the browser has no voice for.
 */
@Injectable({ providedIn: 'root' })
export class Speech {
  private readonly catalog = inject(Catalog);
  private readonly synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;

  /** The browser's voices; many browsers load them a moment after the page. */
  private readonly voices = signal<SpeechSynthesisVoice[]>([]);
  /** The text being read now, so its button can show it. */
  readonly speaking = signal<string | null>(null);

  constructor() {
    if (this.synth) {
      const load = () => this.voices.set(this.synth?.getVoices() ?? []);
      load();
      this.synth.addEventListener('voiceschanged', load);
    }
  }

  /** Whether a word in this language can be read aloud. Reactive: it turns true when the voices load. */
  canSpeak(code: string): boolean {
    return this.voiceFor(code) !== undefined;
  }

  /** Reads the text in the language; a second tap on the same text stops it. */
  speak(text: string, code: string): void {
    const voice = this.voiceFor(code);
    if (!this.synth || !voice) {
      return;
    }
    const again = this.speaking() === text;
    this.synth.cancel();
    if (again) {
      this.speaking.set(null);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.9;
    const done = () => this.speaking.update((now) => (now === text ? null : now));
    utterance.onend = done;
    utterance.onerror = done;
    this.speaking.set(text);
    this.synth.speak(utterance);
  }

  private voiceFor(code: string): SpeechSynthesisVoice | undefined {
    const locale = this.catalog.language(code)?.speechLocale ?? code;
    return pickVoice(this.voices(), locale);
  }
}
