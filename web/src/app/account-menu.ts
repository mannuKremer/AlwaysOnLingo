import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ChatSession } from './chat/chat-session';
import { Auth } from './core/auth';

/** The signed in account: its initial in the top bar, and a menu with the email and Sign out. */
@Component({
  selector: 'app-account-menu',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem],
  template: `
    <button
      type="button"
      [cdkMenuTriggerFor]="menu"
      class="grid size-9 place-items-center rounded-full bg-gradient-to-br from-accent to-magenta text-sm font-bold text-white uppercase"
      i18n-aria-label="@@nav.account"
      aria-label="Account"
      data-testid="account-menu"
    >
      {{ initial() }}
    </button>

    <ng-template #menu>
      <div
        cdkMenu
        class="mt-2 min-w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-xl shadow-accent/10"
      >
        <p class="truncate px-3 py-2 text-sm text-muted" dir="ltr" data-testid="account-email">
          {{ auth.email() }}
        </p>
        <button
          cdkMenuItem
          (cdkMenuItemTriggered)="signOut()"
          class="flex w-full rounded-xl px-3 py-2 text-start text-sm hover:bg-accent-soft focus:bg-accent-soft focus:outline-none"
          data-testid="sign-out"
          i18n="@@nav.sign_out"
        >
          Sign out
        </button>
      </div>
    </ng-template>
  `,
})
export class AccountMenu {
  protected readonly auth = inject(Auth);
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);
  protected readonly initial = computed(() => this.auth.email().charAt(0) || '?');

  protected async signOut(): Promise<void> {
    this.session.reset();
    await this.auth.signOut();
    this.router.navigateByUrl('/sign-in');
  }
}
