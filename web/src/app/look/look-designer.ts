import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { currentLocale } from '../../i18n';
import { pickLookExamples } from './examples';
import { LookMessage, LookSession, MIN_LOOK_LENGTH } from './look-session';

/** A small chat that designs the site's look, shown in the settings panel. */
@Component({
  selector: 'app-look-designer',
  templateUrl: './look-designer.html',
  host: { class: 'flex min-h-0 flex-col' },
})
export class LookDesigner {
  protected readonly session = inject(LookSession);
  protected readonly draft = signal('');
  protected readonly examples = signal(pickLookExamples(3));
  protected readonly canSend = computed(
    () => this.draft().trim().length >= MIN_LOOK_LENGTH && !this.session.busy(),
  );

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    // Keep the newest message in view.
    afterRenderEffect(() => {
      this.session.messages();
      const list = this.list()?.nativeElement;
      list?.scrollTo({ top: list.scrollHeight });
    });
  }

  protected submit(text = this.draft()): void {
    if (this.session.send(text)) {
      this.draft.set('');
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.submit();
    }
  }

  /** The renewal time of the quota, like 02:00, in the user's clock and language. */
  protected renewsAt(message: LookMessage): string | null {
    return message.resetsAt
      ? new Intl.DateTimeFormat(currentLocale(), { hour: '2-digit', minute: '2-digit' }).format(
          message.resetsAt,
        )
      : null;
  }
}
