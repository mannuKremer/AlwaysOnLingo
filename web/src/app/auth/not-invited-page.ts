import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { Auth } from '../core/auth';

/** Signed in, but the service refused the account: not invited, or the wrong sign in method. Only a way out: another account. */
@Component({
  selector: 'app-not-invited-page',
  host: { class: 'flex h-full flex-col items-center overflow-y-auto px-4 pt-[10vh] text-center' },
  template: `
    <img src="icon-192.png" alt="" class="size-20 opacity-60 grayscale" />
    @if (auth.access() === 'wrong_method') {
      <h1
        class="mt-6 max-w-xl text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl"
        i18n="@@auth.wrong_method_title"
      >
        Sign in with Google
      </h1>
      <p class="mt-4 max-w-md text-lg text-muted" i18n="@@auth.wrong_method_body">
        AlwaysOnLingo accepts only Google accounts, and this account signed in another way:
      </p>
    } @else {
      <h1
        class="mt-6 max-w-xl text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl"
        i18n="@@auth.not_invited_title"
      >
        Not on the list yet
      </h1>
      <p class="mt-4 max-w-md text-lg text-muted" i18n="@@auth.not_invited_body">
        AlwaysOnLingo is invite only for now, and this account is not invited:
      </p>
    }
    <p class="mt-2 font-medium" dir="ltr" data-testid="not-invited-email">{{ auth.email() }}</p>
    @if (devSignIn && auth.access() === 'wrong_method') {
      <p class="mt-4 max-w-md text-sm text-muted" i18n="@@auth.wrong_method_dev">
        In development: start the packs service with SIGN_IN_PROVIDERS set to google and email.
      </p>
    }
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
  protected readonly devSignIn = environment.devSignIn;
  private readonly router = inject(Router);

  protected async switchAccount(): Promise<void> {
    await this.auth.signOut();
    this.router.navigateByUrl('/sign-in');
  }
}
