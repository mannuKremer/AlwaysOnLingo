import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { ChatSession } from './chat/chat-session';
import { LocalePicker } from './locale-picker';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, LocalePicker],
  host: { class: 'flex h-dvh bg-canvas text-ink' },
  template: `
    <aside
      class="hidden w-64 shrink-0 flex-col gap-4 border-e border-ink/5 bg-white/70 p-4 md:flex"
    >
      <a routerLink="/" class="flex items-center gap-2.5 px-2 py-1">
        <span class="size-7 rounded-lg bg-gradient-to-br from-accent to-accent-warm"></span>
        <span class="font-semibold tracking-tight">AlwaysOnLingo</span>
      </a>
      <button
        type="button"
        class="flex items-center gap-2 rounded-xl px-3 py-2 text-start text-sm font-medium hover:bg-ink/5"
        (click)="newChat()"
        data-testid="new-chat"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="size-4 fill-current">
          <path d="M9 4h2v5h5v2h-5v5H9v-5H4V9h5z" />
        </svg>
        <ng-container i18n="@@nav.new_chat">New chat</ng-container>
      </button>
      <!-- Saved conversations will be listed here once the service keeps them. -->
      <div class="mt-auto">
        <app-locale-picker />
      </div>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="flex items-center justify-between border-b border-ink/5 bg-white/70 px-4 py-2.5 md:hidden"
      >
        <a routerLink="/" class="flex items-center gap-2">
          <span class="size-6 rounded-md bg-gradient-to-br from-accent to-accent-warm"></span>
          <span class="font-semibold tracking-tight">AlwaysOnLingo</span>
        </a>
        <div class="flex items-center gap-1">
          <app-locale-picker />
          <button
            type="button"
            class="grid size-9 place-items-center rounded-full hover:bg-ink/5"
            (click)="newChat()"
            i18n-aria-label="@@nav.new_chat"
            aria-label="New chat"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5 fill-current">
              <path d="M9 4h2v5h5v2h-5v5H9v-5H4V9h5z" />
            </svg>
          </button>
        </div>
      </header>
      <main class="min-h-0 flex-1">
        <router-outlet />
      </main>
    </div>
  `,
})
export class App {
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/');
  }
}
