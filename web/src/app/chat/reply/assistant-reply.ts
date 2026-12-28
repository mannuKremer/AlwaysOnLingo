import { Component, computed, input, output } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Badger, BadgerMood } from '../../badger/badger';
import { clockTime } from '../../../i18n';
import { AssistantMessage } from '../chat-session';
import { ComparisonCard } from './comparison-card';
import { RememberedLine } from './remembered-line';

const MAX_CHIPS = 6;

/**
 * How the badger looks beside a reply: happy when words came, curious when the bot asks back
 * (a reply that changed nothing and explains nothing) or could not read the request, napping when the
 * service is down, busy or out of today's quota.
 */
export function replyMood(reply: AssistantMessage): BadgerMood {
  switch (reply.status) {
    case 'done':
      if (reply.added?.length) return 'happy';
      return reply.removed?.length || reply.remembered || reply.alreadyKnown?.length
        ? 'neutral'
        : 'curious';
    case 'error':
      return reply.problem === 'invalid' ? 'curious' : 'sleepy';
    default:
      return 'neutral';
  }
}

/** The answer to one message: a waiting line, the bot's reply with what it changed, or what went wrong. */
@Component({
  selector: 'app-assistant-reply',
  imports: [Badger, ComparisonCard, RememberedLine],
  templateUrl: './assistant-reply.html',
})
export class AssistantReply {
  readonly message = input.required<AssistantMessage>();
  /** Whether this failed reply shows Retry: only the latest one, while nothing else runs. */
  readonly canRetry = input(false);
  readonly retry = output();
  readonly undoRemembered = output();
  protected readonly development = environment.development;
  protected readonly mood = computed(() => replyMood(this.message()));

  /** A long first answer would fill the chat with chips: show a few, the list panel has them all. */
  protected readonly shownAdded = computed(() => (this.message().added ?? []).slice(0, MAX_CHIPS));
  protected readonly hiddenAdded = computed(() =>
    Math.max(0, (this.message().added ?? []).length - MAX_CHIPS),
  );

  protected readonly alreadyKnown = computed(() => this.message().alreadyKnown?.join(', '));
  /**
   * Every word of this reply was kept out, because the user knows it. The model wrote its sentence before
   * that was checked, so it may say that it added them: then only the line that is true is shown.
   */
  protected readonly nothingAdded = computed(() => {
    const { added, removed, alreadyKnown, components } = this.message();
    return !!alreadyKnown?.length && !added?.length && !removed?.length && !components?.length;
  });

  /** The renewal time in the user's clock and interface language, like 02:00. */
  protected readonly renewsAt = computed(() => {
    const resetsAt = this.message().resetsAt;
    return resetsAt ? clockTime(resetsAt) : null;
  });
}
