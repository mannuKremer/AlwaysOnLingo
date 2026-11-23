import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AccountMenu } from './account-menu';
import { Badger } from './badger/badger';
import { ChatSession } from './chat/chat-session';
import { HistoryStore } from './chat/history-store';
import { Auth } from './core/auth';
import { LocalePicker } from './locale-picker';
import { LookBackdrop } from './look/look-backdrop';
import { LookPanel } from './look/look-panel';
import { ThemeToggle } from './theme-toggle';

/** As Tailwind's lg: from here on the conversations are a column, below it a drawer. */
const WIDE = '(min-width: 64rem)';

/**
 * The frame: one top bar for the whole site (conversations, new chat, design, language, theme, account)
 * and the page under it.
 */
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
  protected readonly history = inject(HistoryStore);
  /** The conversations button belongs to the chat pages, where the column and the drawer live. */
  protected readonly onChat = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => /^\/(chat|conversations)(\/|$|\?)/.test(event.urlAfterRedirects)),
    ),
    { initialValue: false },
  );

  protected toggleHistory(): void {
    this.history.toggle(matchMedia(WIDE).matches);
  }

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/chat');
  }
}
