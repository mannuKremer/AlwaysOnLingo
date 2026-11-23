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
import { AssistantReply } from './assistant-reply';
import { ChatSession, MIN_MESSAGE_LENGTH } from './chat-session';
import { pickExamples } from './examples';
import { SettingsBar } from './settings-bar';
import { WordList } from './word-list';

@Component({
  selector: 'app-chat-page',
  imports: [AssistantReply, Badger, SettingsBar, WordList],
  host: { class: 'flex h-full min-h-0', '(document:keydown.escape)': 'listOpen.set(false)' },
  templateUrl: './chat-page.html',
})
export class ChatPage {
  protected readonly session = inject(ChatSession);
  private readonly router = inject(Router);
  /** The conversation in the address, /conversations/:id (bound by the router); none on / for a new chat. */
  readonly id = input<string>();
  protected readonly draft = signal('');
  protected readonly canSend = computed(
    () => this.draft().trim().length >= MIN_MESSAGE_LENGTH && !this.session.busy(),
  );
  /** The list lives in a side panel on wide screens, and in a drawer opened by a button on a phone. */
  protected readonly hasList = computed(() => this.session.words().length > 0);
  protected readonly listOpen = signal(false);
  /** Three of the pool, new on every visit. */
  protected readonly examples = pickExamples(3);

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    // /conversations/:id opens that conversation (after a reload or from a link); / is a new chat.
    effect(() => {
      const id = this.id();
      untracked(() => {
        if (id) {
          this.session.load(id);
        } else if (this.session.conversationId()) {
          this.session.reset();
        }
      });
    });

    // Keep the newest message in view.
    afterRenderEffect(() => {
      this.session.messages();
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
