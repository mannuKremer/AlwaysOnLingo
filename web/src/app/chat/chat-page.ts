import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { Badger } from '../badger/badger';
import { AssistantMessage, ChatSession, MIN_MESSAGE_LENGTH } from './chat-session';
import { AssistantReply } from './assistant-reply';
import { ConversationList } from './conversation-list';
import { pickExamples } from './examples';
import { HistoryStore, conversationTitle } from './history-store';
import { SettingsBar } from './settings-bar';
import { WordList } from './word-list';

/**
 * The chat screen, list first: the conversation's words are the page, the bot's latest reply sits above
 * the input, and the whole conversation opens on demand. Past conversations are in a column on the
 * start side of a wide screen, and in a drawer on a phone.
 */
@Component({
  selector: 'app-chat-page',
  imports: [AssistantReply, Badger, ConversationList, SettingsBar, WordList],
  host: {
    class: 'flex h-full min-h-0',
    '(document:keydown.escape)': 'history.drawerOpen.set(false)',
  },
  templateUrl: './chat-page.html',
})
export class ChatPage {
  protected readonly session = inject(ChatSession);
  protected readonly history = inject(HistoryStore);
  private readonly router = inject(Router);
  /** The conversation in the address, /conversations/:id (bound by the router); none on / for a new chat. */
  readonly id = input<string>();
  protected readonly draft = signal('');
  protected readonly canSend = computed(
    () => this.draft().trim().length >= MIN_MESSAGE_LENGTH && !this.session.busy(),
  );
  protected readonly hasList = computed(() => this.session.words().length > 0);
  /** The whole conversation, hidden by default: the list is what matters. */
  protected readonly transcriptOpen = signal(false);
  /** The bot's latest answer (or the one on its way), shown in one line above the input. */
  protected readonly latestReply = computed(() =>
    this.session
      .messages()
      .filter((message): message is AssistantMessage => message.role === 'assistant')
      .at(-1),
  );
  /** The open conversation's title: as the list knows it (a rename shows at once), else as it came. */
  protected readonly pageTitle = computed(() => {
    const id = this.session.conversationId();
    if (!id) {
      return null;
    }
    const item = this.history.items().find((conversation) => conversation.id === id);
    return conversationTitle({
      title: item?.title ?? this.session.title(),
      updated_at: item?.updated_at ?? new Date().toISOString(),
    });
  });
  /** Three of the pool, new on every visit. */
  protected readonly examples = pickExamples(3);

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    // /conversations/:id opens that conversation (after a reload or from a link); / is a new chat.
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.transcriptOpen.set(false);
        if (id) {
          this.session.load(id);
        } else if (this.session.conversationId()) {
          this.session.reset();
        }
      });
    });

    // Keep the newest message of the open conversation in view.
    afterRenderEffect(() => {
      this.session.messages();
      this.transcriptOpen();
      const element = this.scroller()?.nativeElement;
      element?.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
    });
  }

  /** Enter sends, Shift+Enter adds a line. */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
      return;
    }
    event.preventDefault();
    this.submit();
  }

  protected submit(): void {
    if (this.canSend() && this.session.send(this.draft())) {
      this.draft.set('');
    }
  }

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/chat');
  }

  protected useExample(text: string): void {
    this.draft.set(text);
  }
}
