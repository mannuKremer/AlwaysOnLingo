import { Component, computed, input } from '@angular/core';
import { currentLocale } from '../../i18n';
import { AssistantMessage } from './chat-session';
import { WordCard } from './word-card';

/** The answer to one message: a waiting line, the words as cards, or what went wrong. */
@Component({
  selector: 'app-assistant-reply',
  imports: [WordCard],
  templateUrl: './assistant-reply.html',
})
export class AssistantReply {
  readonly message = input.required<AssistantMessage>();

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
