import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AccountMenu } from './account-menu';
import { Badger } from './badger/badger';
import { ChatSession } from './chat/chat-session';
import { Auth } from './core/auth';
import { LookBackdrop } from './look/look-backdrop';
import { SiteSettings } from './settings/site-settings';
import { SiteFooter } from './site-footer';

/** The site's sections, as tabs in the top bar. */
export type Section = 'home' | 'create' | 'lists';

/** Which section a path belongs to; none for the pages outside them (sign in, privacy). */
export function sectionOf(url: string): Section | null {
  if (/^\/home(\/|$|\?)/.test(url)) return 'home';
  if (/^\/(chat|conversations)(\/|$|\?)/.test(url)) return 'create';
  if (/^\/lists(\/|$|\?)/.test(url)) return 'lists';
  return null;
}

/**
 * The frame: one top bar for the whole site (the logo, the sections, settings, account) and the page under it.
 * What belongs to one section, like the conversations and New chat, lives in that section's page.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, AccountMenu, Badger, LookBackdrop, SiteFooter, SiteSettings],
  // No background of its own: the page shows the paper, with the look's pattern on it.
  host: { class: 'flex h-dvh flex-col text-ink' },
  templateUrl: './app.html',
})
export class App {
  protected readonly auth = inject(Auth);
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);
  protected readonly section = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => sectionOf(event.urlAfterRedirects)),
    ),
    { initialValue: null },
  );
  /** Create comes back to the open conversation, so a visit to another section loses nothing. */
  protected readonly createLink = computed(() => {
    const id = this.session.conversationId();
    return id ? `/conversations/${id}` : '/chat';
  });
}
