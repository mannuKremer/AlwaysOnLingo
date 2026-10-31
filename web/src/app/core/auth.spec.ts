import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';
import { MeResponse } from '../api/types';
import { Auth, refusal } from './auth';
import { PacksApi } from './packs-api';

function forbidden(detail: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 403, error: { detail } });
}

describe('refusal', () => {
  it('reads the reason of a 403 from the service', () => {
    expect(refusal(forbidden('This account is not invited'))).toBe('not_invited');
    expect(refusal(forbidden('Sign in with Google'))).toBe('wrong_method');
    expect(refusal(new HttpErrorResponse({ status: 403 }))).toBe('not_invited');
  });
});

describe('Auth.checkAccess', () => {
  function setup(me: PacksApi['me']): Auth {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: PacksApi, useValue: { me } }],
    });
    return TestBed.inject(Auth);
  }

  it('asks the service once for guards that run at the same time', async () => {
    const answer = new Subject<MeResponse>();
    const me = vi.fn(() => answer);
    const auth = setup(me);

    const first = auth.checkAccess();
    const second = auth.checkAccess();
    answer.next({ caller: 'user:1', daily_limit: 50 });
    answer.complete();

    expect(await first).toBe('invited');
    expect(await second).toBe('invited');
    expect(me).toHaveBeenCalledTimes(1);
  });

  it('remembers a wrong sign in method', async () => {
    const auth = setup(() => throwError(() => forbidden('Sign in with Google')));
    expect(await auth.checkAccess()).toBe('wrong_method');
    expect(auth.blocked()).toBe(true);
  });
});
