import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AccountMenu } from './account-menu';
import { ChatSession } from './chat/chat-session';
import { Auth } from './core/auth';
import { LocalePicker } from './locale-picker';
import { ThemeToggle } from './theme-toggle';

/** The frame: one top bar for the whole site (new chat, language, theme, account) and the page under it. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, AccountMenu, LocalePicker, ThemeToggle],
  host: { class: 'flex h-dvh flex-col bg-paper text-ink' },
  templateUrl: './app.html',
})
export class App {
  protected readonly auth = inject(Auth);
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/');
  }
}
