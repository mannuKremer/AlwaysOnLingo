import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SuggestedWord } from '../../api/types';
import { Catalog } from '../../core/catalog';
import { Speech } from '../../core/speech';
import { WordList } from './word-list';

const word = (text: string): SuggestedWord => ({
  word: text,
  translation: text,
  level: 1,
  reason: '',
  verified: true,
});

function render(words: string[], added: string[]) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Catalog, useValue: { direction: () => 'ltr' } },
      { provide: Speech, useValue: { canSpeak: () => false, speaking: signal(null) } },
    ],
  });
  const fixture = TestBed.createComponent(WordList);
  fixture.componentRef.setInput('words', words.map(word));
  fixture.componentRef.setInput('added', added);
  fixture.componentRef.setInput('landing', added);
  fixture.componentRef.setInput('track', { target: 'ru', helper: 'he' });
  fixture.detectChanges();
  const rows = [...fixture.nativeElement.querySelectorAll('[data-testid="word-row"]')];
  return rows.map((row: HTMLElement) => row.style.animationDelay);
}

describe('WordList', () => {
  it('draws the words under their situations, in the order the situations came', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Catalog, useValue: { direction: () => 'ltr' } },
        { provide: Speech, useValue: { canSpeak: () => false, speaking: signal(null) } },
      ],
    });
    const fixture = TestBed.createComponent(WordList);
    fixture.componentRef.setInput('words', [
      { ...word('кофе'), group: 'Behind the counter' },
      { ...word('клиент'), group: 'With customers' },
      word('старое'),
      { ...word('чашка'), group: 'Behind the counter' },
    ]);
    fixture.componentRef.setInput('track', { target: 'ru', helper: 'he' });
    fixture.detectChanges();

    const rows = [...fixture.nativeElement.querySelectorAll('[data-testid="reply-words"] > li')];
    const label = (row: HTMLElement) =>
      (row.querySelector('[data-testid="word"]') ?? row).textContent?.trim().split(/\s+/)[0];
    expect(rows.map(label)).toEqual(['Behind', 'кофе', 'чашка', 'With', 'клиент', 'старое']);
  });

  it('lands the words of the latest reply one after the other, in list order', () => {
    expect(render(['офис', 'стол', 'чай', 'босс'], ['стол', 'босс'])).toEqual([
      '0ms',
      '0ms',
      '0ms',
      '90ms',
    ]);
  });

  it('keeps a long reply short: the pauses shrink to fit', () => {
    const many = Array.from({ length: 40 }, (_, i) => `word-${i}`);
    const delays = render(many, many);
    expect(delays.at(-1)).toBe('1170ms');
  });

  describe('while a reply is on its way', () => {
    function renderPending(words: string[], pending: boolean) {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: Catalog, useValue: { direction: () => 'ltr' } },
          { provide: Speech, useValue: { canSpeak: () => false, speaking: signal(null) } },
        ],
      });
      const fixture = TestBed.createComponent(WordList);
      fixture.componentRef.setInput('words', words.map(word));
      fixture.componentRef.setInput('removed', ['старое']);
      fixture.componentRef.setInput('pending', pending);
      fixture.componentRef.setInput('track', { target: 'ru', helper: 'he' });
      fixture.detectChanges();
      const list: HTMLElement = fixture.nativeElement.querySelector('[data-testid="reply-words"]');
      return {
        list,
        items: [...list.children].map((item) => item.getAttribute('data-testid')),
      };
    }

    it('fills an empty list with placeholders on the first turn', () => {
      const { list, items } = renderPending([], true);
      expect(items).toEqual(Array(5).fill('word-skeleton'));
      expect(list.getAttribute('aria-busy')).toBe('true');
    });

    it('puts a few placeholders below the current words on a later turn', () => {
      const { items } = renderPending(['офис', 'стол'], true);
      expect(items).toEqual(['word-row', 'word-row', ...Array(3).fill('word-skeleton')]);
    });

    it('shows no placeholders once the reply is in', () => {
      const { list, items } = renderPending(['офис'], false);
      expect(items).not.toContain('word-skeleton');
      expect(list.hasAttribute('aria-busy')).toBe(false);
    });
  });
});
