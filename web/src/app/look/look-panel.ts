import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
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

const BELOW: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 10 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 10 },
];

/** A palette button in the top bar that opens a small chat for designing the site's look. */
@Component({
  selector: 'app-look-panel',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin],
  templateUrl: './look-panel.html',
})
export class LookPanel {
  protected readonly session = inject(LookSession);
  protected readonly open = signal(false);
  protected readonly draft = signal('');
  protected readonly positions = BELOW;
  protected readonly examples = signal<string[]>([]);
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

  protected toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.examples.set(pickLookExamples(3));
      this.open.set(true);
    }
  }

  protected close(): void {
    this.open.set(false);
    this.session.close();
    this.draft.set('');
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
