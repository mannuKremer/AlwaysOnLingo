import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { AssistantReply } from './assistant-reply';
import { ChatSession, MIN_MESSAGE_LENGTH } from './chat-session';
import { SettingsBar } from './settings-bar';

@Component({
  selector: 'app-chat-page',
  imports: [AssistantReply, SettingsBar],
  host: { class: 'flex h-full min-h-0 flex-col' },
  templateUrl: './chat-page.html',
})
export class ChatPage {
  protected readonly session = inject(ChatSession);
  protected readonly draft = signal('');
  protected readonly canSend = computed(
    () => this.draft().trim().length >= MIN_MESSAGE_LENGTH && !this.session.busy(),
  );
  protected readonly examples = [
    $localize`:@@chat.example_cafe:I start working in a cafe in Rome next week`,
    $localize`:@@chat.example_move:I am moving to Berlin with my wife and two kids`,
    $localize`:@@chat.example_doctor:I need to see a doctor, I have a fever`,
  ];

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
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

  protected useExample(text: string): void {
    this.draft.set(text);
  }
}
