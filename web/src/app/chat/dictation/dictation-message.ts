import { Component, computed, inject } from '@angular/core';
import { clockTime } from '../../../i18n';
import { COUNTDOWN_SECONDS } from './dictate-button';
import { Dictation } from './dictation';

/** The line below the message box: what the dictation is doing, or why there is no text. */
@Component({
  selector: 'app-dictation-message',
  host: { class: 'block' },
  templateUrl: './dictation-message.html',
})
export class DictationMessage {
  protected readonly state = inject(Dictation).state;
  /** Said once to a screen reader; the seconds themselves are only on the button. */
  protected readonly endsSoon = computed(() => {
    const state = this.state();
    return state.name === 'listening' && state.secondsLeft <= COUNTDOWN_SECONDS;
  });
  protected readonly renewsAt = computed(() => {
    const state = this.state();
    return state.name === 'problem' && state.resetsAt ? clockTime(state.resetsAt) : null;
  });
}
