import { Component, computed, inject, input, output } from '@angular/core';
import { Track } from '../../core/catalog';
import { Dictation } from './dictation';

/** The countdown shows in the last seconds only: before that it would hurry the user. */
export const COUNTDOWN_SECONDS = 10;

/**
 * The microphone beside Send: one tap listens, the next one stops. It shows the state of the
 * Dictation its page provides, and gives the text to the page. Nothing where the browser cannot record.
 */
@Component({
  selector: 'app-dictate-button',
  host: { class: 'contents' },
  templateUrl: './dictate-button.html',
})
export class DictateButton {
  protected readonly dictation = inject(Dictation);
  /** The languages to expect, beside the interface language. */
  readonly track = input.required<Track>();
  readonly dictated = output<string>();

  protected readonly state = this.dictation.state;
  protected readonly listening = computed(() => this.state().name === 'listening');
  protected readonly waiting = computed(() => ['asking', 'writing'].includes(this.state().name));
  protected readonly label = computed(() =>
    this.listening()
      ? $localize`:@@dictation.stop:Stop dictating`
      : $localize`:@@dictation.start:Dictate`,
  );
  protected readonly countdown = computed(() => {
    const state = this.state();
    return state.name === 'listening' && state.secondsLeft <= COUNTDOWN_SECONDS
      ? state.secondsLeft
      : null;
  });

  protected tap(): void {
    this.dictation.tap(this.track(), (text) => this.dictated.emit(text));
  }
}
