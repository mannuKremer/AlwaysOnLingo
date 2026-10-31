import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SettingsStore } from './settings';

describe('SettingsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('swaps the languages when the target takes the helper language', () => {
    const store = TestBed.inject(SettingsStore);
    store.settings.set({ target: 'ru', helper: 'he', level: null });

    store.update({ target: 'he' });

    expect(store.settings()).toEqual({ target: 'he', helper: 'ru', level: null });
  });

  it('keeps the choice in the browser', () => {
    const store = TestBed.inject(SettingsStore);
    store.update({ target: 'it', helper: 'en', level: 2 });
    TestBed.tick();

    expect(JSON.parse(localStorage.getItem('settings') ?? '{}')).toEqual({
      target: 'it',
      helper: 'en',
      level: 2,
    });
  });
});
