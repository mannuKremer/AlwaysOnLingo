import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from '../core/auth';
import { ChatSession } from '../chat/chat-session';

/** Signed in, but the service refused the account. Only a way out: another account. */
@Component({
  selector: 'app-not-invited-page',
  host: { class: 'flex h-full flex-col items-center overflow-y-auto px-4 pt-[10vh] text-center' },
  template: `
    <img src="icon-192.png" alt="" class="size-20 opacity-60 grayscale" />
    <h1
      class="mt-6 max-w-xl text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl"
      i18n="@@auth.not_invited_title"
    >
      Not on the list yet
    </h1>
    <p class="mt-4 max-w-md text-lg text-muted" i18n="@@auth.not_invited_body">
      AlwaysOnLingo is invite only for now, and this account is not invited:
    </p>
    <p class="mt-2 font-medium" dir="ltr" data-testid="not-invited-email">{{ auth.email() }}</p>
    <button
      type="button"
      class="mt-8 h-12 rounded-full border-2 border-line bg-surface px-6 text-base font-medium hover:border-accent"
      (click)="switchAccount()"
      data-testid="switch-account"
      i18n="@@auth.switch_account"
    >
      Use another account
    </button>
  `,
})
export class NotInvitedPage {
  protected readonly auth = inject(Auth);
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);

  protected async switchAccount(): Promise<void> {
    this.session.reset();
    await this.auth.signOut();
    this.router.navigateByUrl('/sign-in');
  }
}
