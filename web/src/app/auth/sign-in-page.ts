import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../environments/environment';
import { Auth } from '../core/auth';

/** The door: Google in production, and in development a password form for the local test user. */
@Component({
  selector: 'app-sign-in-page',
  imports: [RouterLink],
  host: { class: 'flex h-full flex-col items-center overflow-y-auto px-4 pt-[10vh] text-center' },
  template: `
    <img src="icon-192.png" alt="" class="size-20 drop-shadow-lg" />
    <h1
      class="mt-6 max-w-xl text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl"
      i18n="@@auth.title"
    >
      Your words, everywhere
    </h1>
    <p class="mt-4 max-w-md text-lg text-muted" i18n="@@auth.body">
      Sign in to get the words that matter for your situations. The site is invite only for now.
    </p>

    @if (googleSignIn) {
      <button
        type="button"
        class="mt-8 flex h-12 items-center gap-3 rounded-full border-2 border-line bg-surface px-6 text-base font-medium hover:border-accent disabled:opacity-50"
        [disabled]="busy()"
        (click)="google()"
        data-testid="google-sign-in"
      >
        <svg aria-hidden="true" viewBox="0 0 48 48" class="size-5">
          <path
            fill="#FFC107"
            d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
          />
          <path
            fill="#FF3D00"
            d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
          />
          <path
            fill="#4CAF50"
            d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
          />
          <path
            fill="#1976D2"
            d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
          />
        </svg>
        <span i18n="@@auth.google">Continue with Google</span>
      </button>
    }

    @if (auth.refused()) {
      <p
        class="mt-6 max-w-md rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
        role="alert"
        data-testid="sign-in-refused"
      >
        <ng-container i18n="@@auth.refused"
          >The word service did not accept this sign in. Sign in again.</ng-container
        >
        @if (devSignIn) {
          <span class="mt-1 block" i18n="@@auth.refused_dev"
            >In development: is the packs service running with SUPABASE_URL and
            SUPABASE_SECRET_KEY?</span
          >
        }
      </p>
    }
    @if (auth.error(); as error) {
      <p
        class="mt-4 max-w-md rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
        role="alert"
        dir="auto"
        data-testid="sign-in-error"
      >
        {{ error }}
      </p>
    }

    @if (devSignIn) {
      <form
        class="mt-10 flex w-full max-w-sm flex-col gap-2 rounded-3xl border-2 border-dashed border-line p-4 text-start"
        (submit)="$event.preventDefault(); password()"
        data-testid="dev-sign-in"
      >
        <p class="text-sm font-medium text-muted" i18n="@@auth.dev_title">
          Local test user (development only)
        </p>
        <input
          type="email"
          autocomplete="username"
          dir="ltr"
          class="h-10 rounded-xl border border-line bg-surface px-3 outline-none placeholder:text-muted focus:border-accent"
          i18n-aria-label="@@auth.email"
          aria-label="Email"
          i18n-placeholder="@@auth.email"
          placeholder="Email"
          [value]="email()"
          (input)="email.set($any($event.target).value)"
        />
        <input
          type="password"
          autocomplete="current-password"
          class="h-10 rounded-xl border border-line bg-surface px-3 outline-none placeholder:text-muted focus:border-accent"
          i18n-aria-label="@@auth.password"
          aria-label="Password"
          i18n-placeholder="@@auth.password"
          placeholder="Password"
          [value]="secret()"
          (input)="secret.set($any($event.target).value)"
        />
        <button
          type="submit"
          class="h-10 rounded-xl bg-ink text-sm font-medium text-paper disabled:opacity-50"
          [disabled]="busy()"
          i18n="@@auth.dev_submit"
        >
          Sign in
        </button>
      </form>
    }

    <a
      routerLink="/privacy"
      class="mt-auto pt-10 pb-6 text-sm text-muted underline"
      data-testid="privacy-link"
      i18n="@@auth.privacy"
      >Privacy</a
    >
  `,
})
export class SignInPage {
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);
  protected readonly googleSignIn = environment.googleSignIn;
  protected readonly devSignIn = environment.devSignIn;
  protected readonly busy = signal(false);
  protected readonly email = signal('');
  protected readonly secret = signal('');

  protected async google(): Promise<void> {
    this.busy.set(true);
    await this.auth.signInWithGoogle();
    // On success the browser has already left for Google.
    this.busy.set(false);
  }

  protected async password(): Promise<void> {
    this.busy.set(true);
    const signedIn = await this.auth.signInWithPassword(this.email().trim(), this.secret());
    this.busy.set(false);
    if (signedIn) {
      this.router.navigateByUrl('/');
    }
  }
}
