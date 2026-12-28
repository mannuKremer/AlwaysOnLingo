import {
  Component,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
  Injector,
} from '@angular/core';
import { LookDesigner } from '../look/look-designer';
import { MemoryPanel } from '../memory/memory-panel';
import { LocalePicker } from './locale-picker';
import { ThemeToggle } from './theme-toggle';

/**
 * A gear in the top bar that opens the settings at the end side of the page: the look, the theme, the
 * interface language and what the chat remembers. The panel does not cover the page and stays open while it is used, so a new
 * look shows on the real page; only its close button or Escape hides it.
 */
@Component({
  selector: 'app-site-settings',
  imports: [LookDesigner, LocalePicker, MemoryPanel, ThemeToggle],
  templateUrl: './site-settings.html',
  host: { '(document:keydown.escape)': 'escape()' },
})
export class SiteSettings {
  /** The look and the memory need a signed in, invited user; theme and language are for everyone. */
  readonly forUser = input(false);

  protected readonly open = signal(false);
  private readonly injector = inject(Injector);
  private readonly gear = viewChild.required<ElementRef<HTMLButtonElement>>('gear');
  private readonly closer = viewChild<ElementRef<HTMLButtonElement>>('closer');

  protected toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.open.set(true);
      afterNextRender(() => this.closer()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  protected escape(): void {
    if (this.open()) {
      this.close();
    }
  }

  protected close(): void {
    this.open.set(false);
    this.gear().nativeElement.focus();
  }
}
