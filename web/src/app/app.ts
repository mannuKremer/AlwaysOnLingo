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
  template: `
    <header class="flex shrink-0 items-center gap-3 px-4 pt-3 pb-2 sm:px-6">
      <a routerLink="/" class="flex items-center gap-2.5 rounded-xl" (click)="newChat()">
        <img src="logo.png" alt="" class="size-9" />
        <span class="hidden text-lg font-bold tracking-tight sm:inline">AlwaysOnLingo</span>
      </a>
      <div class="ms-auto flex items-center gap-2">
        @if (auth.session() && auth.access() !== 'not_invited') {
          <button
            type="button"
            class="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium hover:border-accent/50"
            (click)="newChat()"
            data-testid="new-chat"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="size-4"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span class="hidden sm:inline" i18n="@@nav.new_chat">New chat</span>
          </button>
        }
        <app-locale-picker />
        <app-theme-toggle />
        @if (auth.session()) {
          <app-account-menu />
        }
      </div>
    </header>
    <main class="min-h-0 flex-1">
      <router-outlet />
    </main>
  `,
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
