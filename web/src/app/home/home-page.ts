import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { currentLocale } from '../../i18n';
import { Badger } from '../badger/badger';
import { ChatSession } from '../chat/chat-session';
import { HistoryStore, conversationTitle } from '../chat/history-store';
import { ConversationSummary } from '../api/types';

/** What the Lock Screen shows now and this week: made up until lists can be saved and put there. */
const SAMPLE = {
  list: 'A café in Rome',
  word: 'cornetto',
  translation: 'קרואסון',
  words: 24,
  times: 12,
};

/**
 * Home, for signed in users: what is on the Lock Screen now, the latest conversations, and what comes later.
 * A mockup: the Lock Screen and the week are samples; the conversations are the user's own.
 */
@Component({
  selector: 'app-home-page',
  imports: [Badger, RouterLink],
  host: { class: 'block h-full overflow-y-auto' },
  templateUrl: './home-page.html',
})
export class HomePage {
  private readonly session = inject(ChatSession);
  protected readonly history = inject(HistoryStore);
  protected readonly sample = SAMPLE;
  protected readonly recent = computed(() => this.history.items().slice(0, 4));
  /** The clock on the drawn Lock Screen, as the phone would show it. */
  protected readonly now = new Date();
  protected readonly time = new Intl.DateTimeFormat(currentLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  }).format(this.now);
  protected readonly day = new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(this.now);

  protected title(item: ConversationSummary): string {
    return conversationTitle(item);
  }

  protected newConversation(): void {
    this.session.reset();
  }
}
