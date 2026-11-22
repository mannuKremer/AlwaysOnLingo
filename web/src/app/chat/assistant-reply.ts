import { Component, computed, input } from '@angular/core';
import { environment } from '../../environments/environment';
import { Badger } from '../badger/badger';
import { currentLocale } from '../../i18n';
import { AssistantMessage } from './chat-session';

const MAX_CHIPS = 6;

/** The answer to one message: a waiting line, the bot's reply with what it changed, or what went wrong. */
@Component({
  selector: 'app-assistant-reply',
  imports: [Badger],
  templateUrl: './assistant-reply.html',
})
export class AssistantReply {
  readonly message = input.required<AssistantMessage>();
  protected readonly development = environment.development;

  /** A long first answer would fill the chat with chips: show a few, the list panel has them all. */
  protected readonly shownAdded = computed(() => (this.message().added ?? []).slice(0, MAX_CHIPS));
  protected readonly hiddenAdded = computed(() =>
    Math.max(0, (this.message().added ?? []).length - MAX_CHIPS),
  );

  /** The renewal time in the user's clock and interface language, like 02:00. */
  protected readonly renewsAt = computed(() => {
    const resetsAt = this.message().resetsAt;
    return resetsAt
      ? new Intl.DateTimeFormat(currentLocale(), { hour: '2-digit', minute: '2-digit' }).format(
          resetsAt,
        )
      : null;
  });
}
