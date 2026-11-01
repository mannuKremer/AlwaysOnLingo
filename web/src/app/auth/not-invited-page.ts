import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { Auth } from '../core/auth';

/** Signed in, but the service refused the account: not invited, or the wrong sign in method. Only a way out: another account. */
@Component({
  selector: 'app-not-invited-page',
  host: { class: 'flex h-full flex-col items-center overflow-y-auto px-4 pt-[10vh] text-center' },
  templateUrl: './not-invited-page.html',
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
