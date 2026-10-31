import { Component, computed, input } from '@angular/core';
import { currentLocale } from '../../i18n';
import { AssistantMessage } from './chat-session';
import { WordCard } from './word-card';

/** The answer to one message: a waiting line, the words as cards, or what went wrong. */
@Component({
  selector: 'app-assistant-reply',
  imports: [WordCard],
  template: `
    @let reply = message();
    @switch (reply.status) {
      @case ('pending') {
        <div
          class="flex items-center gap-3 text-sm text-muted"
          role="status"
          data-testid="reply-pending"
        >
          <span class="flex gap-1" aria-hidden="true">
            <span class="size-2 animate-bounce rounded-full bg-accent"></span>
            <span
              class="size-2 animate-bounce rounded-full bg-magenta [animation-delay:120ms]"
            ></span>
            <span class="size-2 animate-bounce rounded-full bg-mint [animation-delay:240ms]"></span>
          </span>
          <span i18n="@@reply.pending">Looking for words…</span>
        </div>
      }
      @case ('stopped') {
        <p class="text-sm text-muted" i18n="@@reply.stopped">Stopped.</p>
      }
      @case ('error') {
        <p
          class="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          role="alert"
          data-testid="reply-error"
        >
          @switch (reply.problem) {
            @case ('unreachable') {
              <ng-container i18n="@@reply.unreachable"
                >Cannot reach the word service. Is it running on port 8001?</ng-container
              >
            }
            @case ('busy') {
              <ng-container i18n="@@reply.busy"
                >The word service is busy. Try again in a moment.</ng-container
              >
            }
            @case ('timeout') {
              <ng-container i18n="@@reply.timeout">No answer for too long. Try again.</ng-container>
            }
            @case ('quota') {
              @if (renewsAt(); as time) {
                <ng-container i18n="@@reply.quota_until"
                  >You have used today's requests. More at {{ time }}.</ng-container
                >
              } @else {
                <ng-container i18n="@@reply.quota"
                  >You have used today's requests. More tomorrow.</ng-container
                >
              }
            }
            @case ('invalid') {
              <ng-container i18n="@@reply.invalid"
                >The service could not read this request.</ng-container
              >
            }
            @default {
              <ng-container i18n="@@reply.failed">Something went wrong. Try again.</ng-container>
            }
          }
        </p>
      }
      @case ('done') {
        @if (reply.result; as result) {
          <div class="flex flex-col gap-3" data-testid="reply-words">
            <p class="text-sm text-muted" i18n="@@reply.summary">
              {{ result.words.length }} words: {{ result.from_catalog }} from the catalog,
              {{ result.generated }} generated
            </p>
            <div class="rise grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              @for (word of result.words; track $index) {
                <app-word-card [word]="word" [track]="reply.track" />
              }
            </div>
          </div>
        }
      }
    }
  `,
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
