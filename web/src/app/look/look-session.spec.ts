import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { falafel } from '../../testing/looks';
import { Look, LookResponse } from '../api/types';
import { PacksApi } from '../core/packs-api';
import { LookSession } from './look-session';
import { LookStore } from './look-store';

const sea: Look = { ...falafel, name: 'Sea', pattern: 'waves', motif: '🌊' };

function reply(look: Look | null, message: string): LookResponse {
  return { look, message, adjusted: [], model: 'fake' };
}

function setup(look: PacksApi['look']): { session: LookSession; store: LookStore } {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PacksApi, useValue: { look } },
    ],
  });
  return { session: TestBed.inject(LookSession), store: TestBed.inject(LookStore) };
}

describe('LookSession', () => {
  it('applies each answer and sends the current look with the conversation so far', () => {
    const look = vi
      .fn()
      .mockReturnValueOnce(of(reply(falafel, 'Golden brown with bubbles.')))
      .mockReturnValueOnce(of(reply(sea, 'Now the sea.')));
    const { session, store } = setup(look);

    session.send('falafel in oil');
    expect(store.look()).toEqual(falafel);
    expect(look).toHaveBeenLastCalledWith({
      text: 'falafel in oil',
      current: null,
      history: [],
      locale: 'en',
    });

    session.send('the sea instead');
    expect(store.look()).toEqual(sea);
    expect(look).toHaveBeenLastCalledWith({
      text: 'the sea instead',
      current: falafel,
      history: [
        { role: 'user', text: 'falafel in oil' },
        { role: 'designer', text: 'Golden brown with bubbles.' },
      ],
      locale: 'en',
    });
  });

  it('keeps the look when the designer asks a question instead', () => {
    const look = vi
      .fn()
      .mockReturnValueOnce(of(reply(falafel, 'Golden brown with bubbles.')))
      .mockReturnValueOnce(of(reply(null, 'Nice to meet you! A place, a food or a mood?')));
    const { session, store } = setup(look);

    session.send('falafel in oil');
    session.send('Mannu');
    expect(store.look()).toEqual(falafel);
    expect(session.messages().at(-1)).toMatchObject({
      status: 'done',
      text: 'Nice to meet you! A place, a food or a mood?',
    });
    // Undo goes back over the falafel only: the question added no step.
    session.undo();
    expect(store.look()).toBeNull();
    expect(session.canUndo()).toBe(false);
  });

  it('undoes back through the looks, and the original look can be undone too', () => {
    const look = vi
      .fn()
      .mockReturnValueOnce(of(reply(falafel, 'a')))
      .mockReturnValueOnce(of(reply(sea, 'b')));
    const { session, store } = setup(look);
    session.send('falafel');
    session.send('sea');

    session.useDefault();
    expect(store.look()).toBeNull();
    session.undo();
    expect(store.look()).toEqual(sea);
    session.undo();
    expect(store.look()).toEqual(falafel);
    session.undo();
    expect(store.look()).toBeNull();
    expect(session.canUndo()).toBe(false);
  });

  it('keeps the look when the service fails, and says why', () => {
    const { session, store } = setup(() =>
      throwError(() => new HttpErrorResponse({ status: 503 })),
    );
    session.send('falafel');
    expect(store.look()).toBeNull();
    expect(session.messages().at(-1)).toMatchObject({ status: 'error', problem: 'busy' });
  });

  it('asks again with the same text on Retry', () => {
    const look = vi
      .fn()
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 503,
              error: { detail: 'x', problem: 'unusable_answer' },
            }),
        ),
      )
      .mockReturnValueOnce(of(reply(falafel, 'Golden brown.')));
    const { session, store } = setup(look);

    session.send('falafel');
    const failed = session.messages().at(-1)!;
    expect(failed).toMatchObject({ status: 'error', problem: 'unusable_answer' });

    expect(session.retry(failed.id)).toBe(true);

    expect(look).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'falafel', history: [] }),
    );
    expect(session.messages().map((message) => message.status)).toEqual(['done', 'done']);
    expect(store.look()).toEqual(falafel);
    expect(session.retryable()).toBeNull();
  });
});
