import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, fromEvent, takeUntil, timeout } from 'rxjs';
import { currentLocale } from '../../../i18n';
import { config } from '../../config';
import { Track } from '../../core/catalog';
import { PacksApi } from '../../core/packs-api';
import { LiveRecording, Recording, RecorderError, VoiceRecorder } from '../../core/voice-recorder';
import { describeProblem } from '../chat-session';

export interface DictationProblem {
  problem: 'blocked' | 'nothing_heard' | 'quota' | 'failed';
  /** When the daily quota renews, for a 'quota' problem. */
  resetsAt?: Date;
}

/** Always exactly one of these (specs/001-voice-input/data-model.md, Dictation states). */
export type DictationState =
  | { name: 'idle' }
  | { name: 'asking' }
  | { name: 'listening'; secondsLeft: number }
  | { name: 'writing' }
  | ({ name: 'problem' } & DictationProblem);

export const MAX_SECONDS = 120;
/** Shorter than this is two taps by mistake: it is not sent. */
export const MIN_SECONDS = 0.5;

/**
 * Speech into text, for one message box: records between two taps and asks the service for the words.
 * Provided by the page that shows it, so it ends with that page and lets go of the microphone.
 */
@Injectable()
export class Dictation {
  private readonly recorder = inject(VoiceRecorder);
  private readonly api = inject(PacksApi);
  private readonly current = signal<DictationState>({ name: 'idle' });
  /** Throws away the dictation in progress, at whatever step it is. */
  private dropping?: AbortController;
  private live?: LiveRecording;

  readonly state = this.current.asReadonly();
  readonly supported = this.recorder.supported;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.drop());
  }

  /** The button was pressed. What it does depends on the state; while asking or writing, nothing. */
  tap(track: Track, onText: (text: string) => void): void {
    switch (this.current().name) {
      case 'idle':
      case 'problem':
        void this.dictate(track, onText);
        break;
      case 'listening':
        this.live?.stop();
        break;
    }
  }

  /** The user left: no text will come, and the microphone goes off. */
  drop(): void {
    this.dropping?.abort();
    this.current.set({ name: 'idle' });
  }

  /** One dictation from the first tap to the text: every arrow between the states is here. */
  private async dictate(track: Track, onText: (text: string) => void): Promise<void> {
    const dropping = new AbortController();
    this.dropping = dropping;
    try {
      this.current.set({ name: 'asking' });
      this.live = await this.recorder.start(dropping.signal);

      const recording = await this.listen(this.live);

      this.current.set({ name: 'writing' });
      const text = await this.write(recording, track, dropping.signal);

      if (text) {
        this.current.set({ name: 'idle' });
        onText(text);
      } else {
        this.current.set({ name: 'problem', problem: 'nothing_heard' });
      }
    } catch (error) {
      // After a drop the state is already idle, or belongs to a newer dictation.
      if (!dropping.signal.aborted) {
        this.current.set({ name: 'problem', ...nameProblem(error) });
      }
    }
  }

  /** Counts down until the recording ends, and ends it when the time is up. */
  private async listen(live: LiveRecording): Promise<Recording> {
    // By the clock and not by counting ticks: a browser slows the timers of a tab in the background.
    const endsAt = Date.now() + MAX_SECONDS * 1000;
    const showTimeLeft = () => {
      const secondsLeft = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      this.current.set({ name: 'listening', secondsLeft });
      if (secondsLeft === 0) {
        live.stop();
      }
    };

    showTimeLeft();
    const timer = setInterval(showTimeLeft, 1000);
    try {
      return await live.finished;
    } finally {
      clearInterval(timer);
    }
  }

  private async write(recording: Recording, track: Track, dropped: AbortSignal): Promise<string> {
    if (recording.seconds < MIN_SECONDS) {
      return '';
    }
    const languages = { target: track.target, helper: track.helper, locale: currentLocale() };
    const { text } = await firstValueFrom(
      this.api
        .transcribe(recording.blob, languages)
        // A drop also cancels the request.
        .pipe(timeout(config.requestTimeoutMs), takeUntil(fromEvent(dropped, 'abort'))),
    );
    return text;
  }
}

function nameProblem(error: unknown): DictationProblem {
  if (error instanceof RecorderError) {
    return { problem: error.problem };
  }
  const { problem, resetsAt } = describeProblem(error);
  return problem === 'quota' ? { problem, resetsAt } : { problem: 'failed' };
}
