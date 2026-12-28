import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RememberedWord } from '../api/types';
import { Catalog } from '../core/catalog';
import { MemoryStore } from './memory-store';

/**
 * The Memory section of Site settings: the switch, and the words the user said they know, by language,
 * each with Delete, and all of them with Delete everything.
 */
@Component({
  selector: 'app-memory-panel',
  providers: [MemoryStore],
  templateUrl: './memory-panel.html',
})
export class MemoryPanel {
  protected readonly store = inject(MemoryStore);
  protected readonly catalog = inject(Catalog);
  /** By the language's name, so the groups stay in place when a word leaves or joins. */
  protected readonly groups = computed(() =>
    this.store
      .groups()
      .map((group) => ({ ...group, language: this.catalog.name(group.target, true) }))
      .sort((one, other) => one.language.localeCompare(other.language)),
  );
  /** Delete everything was pressed once and waits for the answer. */
  protected readonly confirming = signal(false);

  private readonly injector = inject(Injector);
  private closed = false;
  private readonly section = viewChild<ElementRef<HTMLElement>>('section');
  private readonly wordButtons = viewChildren<ElementRef<HTMLElement>>('forget');
  private readonly deleteAll = viewChild<ElementRef<HTMLElement>>('deleteAll');
  private readonly keep = viewChild<ElementRef<HTMLElement>>('keep');

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.closed = true));
  }

  protected deleteLabel(word: string): string {
    return $localize`:@@memory.delete_word:Delete ${word}:word:`;
  }

  protected toggle(): void {
    void this.store.setEnabled(!this.store.memory()?.enabled);
  }

  protected async remove(word: RememberedWord, button: HTMLElement): Promise<void> {
    const position = this.wordButtons().findIndex((other) => other.nativeElement === button);
    if (await this.store.forget(word)) {
      // Its button is gone with it: the focus goes to the next word, or the last one.
      this.focus(() => this.wordButtons()[position] ?? this.wordButtons().at(-1) ?? this.section());
    }
  }

  protected ask(): void {
    this.confirming.set(true);
    this.focus(() => this.keep());
  }

  protected cancel(): void {
    this.confirming.set(false);
    this.focus(() => this.deleteAll());
  }

  protected async forgetEverything(): Promise<void> {
    if (await this.store.forgetEverything()) {
      this.confirming.set(false);
      this.focus(() => this.section());
    }
  }

  /** Moves the focus once the page shows the change, unless the settings were closed meanwhile. */
  private focus(target: () => ElementRef<HTMLElement> | undefined): void {
    if (this.closed) return;
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
