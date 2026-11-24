import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { currentLocale } from '../../i18n';
import { Badger } from '../badger/badger';
import { ChatSession } from '../chat/chat-session';

/** One saved list, as the page will show it once lists can be saved (a mockup until then). */
interface SampleList {
  id: string;
  title: string;
  target: string;
  helper: string;
  count: number;
  updated: string;
  onLockScreen: boolean;
  words: { word: string; translation: string }[];
}

/** Made up lists in several tracks: the page's design before the data model exists. */
const SAMPLE_LISTS: SampleList[] = [
  {
    id: 'cafe',
    title: 'A café in Rome',
    target: 'it',
    helper: 'he',
    count: 24,
    updated: '2026-11-23',
    onLockScreen: true,
    words: [
      { word: 'caffè', translation: 'קפה' },
      { word: 'cornetto', translation: 'קרואסון' },
      { word: 'il conto', translation: 'החשבון' },
      { word: 'tavolo', translation: 'שולחן' },
      { word: 'cameriere', translation: 'מלצר' },
      { word: 'zucchero', translation: 'סוכר' },
    ],
  },
  {
    id: 'doctor',
    title: 'A visit to the doctor',
    target: 'ru',
    helper: 'he',
    count: 18,
    updated: '2026-11-20',
    onLockScreen: false,
    words: [
      { word: 'врач', translation: 'רופא' },
      { word: 'боль', translation: 'כאב' },
      { word: 'рецепт', translation: 'מרשם' },
      { word: 'аптека', translation: 'בית מרקחת' },
      { word: 'температура', translation: 'חום' },
      { word: 'кашель', translation: 'שיעול' },
    ],
  },
  {
    id: 'fintech',
    title: 'First week at a fintech',
    target: 'en',
    helper: 'he',
    count: 30,
    updated: '2026-11-12',
    onLockScreen: false,
    words: [
      { word: 'invoice', translation: 'חשבונית' },
      { word: 'payment', translation: 'תשלום' },
      { word: 'colleague', translation: 'עמית' },
      { word: 'transfer', translation: 'העברה' },
      { word: 'meeting', translation: 'פגישה' },
      { word: 'deadline', translation: 'מועד אחרון' },
    ],
  },
];

/**
 * My lists: the lists the user saved from conversations, and which one rotates on the Lock Screen.
 * A mockup for now: the lists are samples and the buttons do nothing, until a list can be saved.
 */
@Component({
  selector: 'app-lists-page',
  imports: [Badger, RouterLink],
  host: { class: 'block h-full overflow-y-auto' },
  templateUrl: './lists-page.html',
})
export class ListsPage {
  private readonly session = inject(ChatSession);
  protected readonly lists = SAMPLE_LISTS;
  private readonly dates = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium' });

  protected date(day: string): string {
    return this.dates.format(new Date(`${day}T12:00:00`));
  }

  protected newList(): void {
    this.session.reset();
  }
}
