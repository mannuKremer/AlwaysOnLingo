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
import { ResizeHandle } from '../resize-handle/resize-handle';
import { ChatSession, MIN_MESSAGE_LENGTH } from './chat-session';
import { AssistantReply } from './assistant-reply';
import { ConversationList } from './conversation-list';
import { pickExamples } from './examples';
import { HistoryStore, conversationTitle } from './history-store';
import { SettingsBar } from './settings-bar';
import { WordList } from './word-list';

/** As Tailwind's lg: from here on the conversations are a column, below it a drawer. */
const WIDE = '(min-width: 64rem)';

/**
 * The chat screen, the Create section: the conversation and its list of words side by side, equally wide until the user drags
 * the handle between them, each scrolling on its own; on a phone, two tabs. Past conversations are in a column on the start side of a wide screen,
 * and in a drawer on a phone.
 */
@Component({
  selector: 'app-chat-page',
  imports: [AssistantReply, Badger, ConversationList, ResizeHandle, SettingsBar, WordList],
  host: {
    class: 'flex min-h-0 flex-1',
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
  /** The list shows once it has words, or while the first reply is on its way (its placeholders). */
  protected readonly hasList = computed(
    () => this.session.words().length > 0 || this.session.busy(),
  );
  /** On a phone only one pane fits: the conversation or the list. */
  protected readonly tab = signal<'chat' | 'list'>('chat');
  /** Words the latest reply added, counted on the List tab while the conversation is shown. */
  protected readonly newWords = computed(() => {
    const added = this.session.lastAdded().length;
    // On the first turn everything is new, as in the list: no count then.
    return added < this.session.words().length ? added : 0;
  });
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
        this.tab.set('chat');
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
      this.tab();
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

  /** After a reply that left words in the list, one tap asks for more, as the reply offers. */
  protected readonly canAskMore = computed(() => {
    const last = this.session.messages().at(-1);
    return last?.role === 'assistant' && last.status === 'done' && this.session.words().length > 0;
  });

  protected askMore(): void {
    // In the user's words: the reply offered more, this takes it. Read here, not when the module
    // loads, which is before the interface language's translations are in.
    this.session.send($localize`:@@chat.more_message:More words, please`);
  }

  protected submit(): void {
    if (this.canSend() && this.session.send(this.draft())) {
      this.draft.set('');
    }
  }

  protected toggleHistory(): void {
    this.history.toggle(matchMedia(WIDE).matches);
  }

  protected newChat(): void {
    this.session.reset();
    this.router.navigateByUrl('/chat');
  }

  protected useExample(text: string): void {
    this.draft.set(text);
  }
}
