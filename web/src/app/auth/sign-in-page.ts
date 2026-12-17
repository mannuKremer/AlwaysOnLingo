import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { Auth } from '../core/auth';

/** The door: Google in production, and in development a password form for the local test user. */
@Component({
  selector: 'app-sign-in-page',
  host: { class: 'flex flex-col items-center px-4 pt-[10vh] text-center' },
  templateUrl: './sign-in-page.html',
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
      this.router.navigateByUrl('/home');
    }
  }
}
