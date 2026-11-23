import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AccountMenu } from './account-menu';
import { Badger } from './badger/badger';
import { ChatSession } from './chat/chat-session';
import { Auth } from './core/auth';
import { LookBackdrop } from './look/look-backdrop';
import { SiteSettings } from './settings/site-settings';

/** The frame: one top bar for the whole site (new chat, settings, account) and the page under it. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, AccountMenu, Badger, LookBackdrop, SiteSettings],
  // No background of its own: the page shows the paper, with the look's pattern on it.
  host: { class: 'flex h-dvh flex-col text-ink' },
  templateUrl: './app.html',
})
export class App {
  protected readonly auth = inject(Auth);
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/chat');
  }
}
