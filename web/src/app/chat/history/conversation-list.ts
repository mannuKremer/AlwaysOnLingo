import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ConversationSummary } from '../../api/types';
import { ChatSession } from '../chat-session';
import { HistoryStore, conversationTitle } from './history-store';

/** The most a title may hold, as in the service (TITLE_MAX). */
const TITLE_MAX = 80;

/**
 * The conversations column: New chat, a search, and the conversations grouped by date, each with a menu
 * to rename it in place or delete it after a confirm.
 */
@Component({
  selector: 'app-conversation-list',
  imports: [RouterLink, CdkMenuTrigger, CdkMenu, CdkMenuItem],
  host: { class: 'flex min-h-0 flex-col' },
  templateUrl: './conversation-list.html',
})
export class ConversationList {
  protected readonly history = inject(HistoryStore);
  private readonly session = inject(ChatSession);
  private readonly router = inject(Router);

  /** The conversation on screen, highlighted. */
  readonly activeId = input<string | null>(null);
  /** A conversation or New chat was chosen: the drawer closes. */
  readonly chosen = output<void>();

  protected readonly titleMax = TITLE_MAX;
  protected readonly title = conversationTitle;
  /** The row being renamed, and its text so far. */
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal('');
  /** The row asking "Delete?". */
  protected readonly confirming = signal<string | null>(null);
  /** The row whose rename or delete the service refused. */
  protected readonly failed = signal<string | null>(null);

  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  constructor() {
    // The rename field takes the focus with its text selected, ready to type over.
    afterRenderEffect(() => {
      const element = this.renameInput()?.nativeElement;
      if (element && document.activeElement !== element) {
        element.focus();
        element.select();
      }
    });
  }

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/chat');
    this.chosen.emit();
  }

  protected startRename(item: ConversationSummary): void {
    this.confirming.set(null);
    this.failed.set(null);
    this.draft.set(item.title ?? '');
    this.editing.set(item.id);
  }

  protected cancelRename(): void {
    this.editing.set(null);
  }

  protected saveRename(item: ConversationSummary): void {
    if (this.editing() !== item.id) {
      return; // Enter saved it already; this is the blur that follows.
    }
    const title = this.draft().trim();
    this.editing.set(null);
    if (!title || title === item.title) {
      return;
    }
    this.history.rename(item.id, title).subscribe({
      next: (renamed) => {
        if (item.id === this.session.conversationId()) {
          this.session.title.set(renamed.title ?? null);
        }
      },
      error: () => this.failed.set(item.id),
    });
  }

  protected onRenameKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation(); // the drawer stays open
      this.cancelRename();
    }
  }

  protected askDelete(item: ConversationSummary): void {
    this.editing.set(null);
    this.failed.set(null);
    this.confirming.set(item.id);
  }

  protected confirmDelete(item: ConversationSummary): void {
    this.confirming.set(null);
    this.history.remove(item.id).subscribe({
      next: () => {
        // The open conversation is gone: start a new one.
        if (item.id === this.session.conversationId() || item.id === this.activeId()) {
          this.session.reset();
          this.router.navigateByUrl('/chat');
        }
      },
      error: () => this.failed.set(item.id),
    });
  }
}
