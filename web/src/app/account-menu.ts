import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from './core/auth';

/** The signed in account: its initial in the top bar, and a menu with the email and Sign out. */
@Component({
  selector: 'app-account-menu',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem],
  templateUrl: './account-menu.html',
})
export class AccountMenu {
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);
  protected readonly initial = computed(() => this.auth.email().charAt(0) || '?');

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    this.router.navigateByUrl('/sign-in');
  }
}
