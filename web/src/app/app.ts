import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AccountMenu } from './account-menu';
import { Badger } from './badger/badger';
import { ChatSession } from './chat/chat-session';
import { Auth } from './core/auth';
import { LocalePicker } from './locale-picker';
import { LookBackdrop } from './look/look-backdrop';
import { LookPanel } from './look/look-panel';
import { ThemeToggle } from './theme-toggle';

/** The frame: one top bar for the whole site (new chat, design, language, theme, account) and the page under it. */
@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    RouterLink,
    AccountMenu,
    Badger,
    LocalePicker,
    LookBackdrop,
    LookPanel,
    ThemeToggle,
  ],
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
