import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Auth } from './auth';
import { authInterceptor } from './auth-interceptor';
import { ANSWERED_BY_CALLER } from './packs-api';

function setup(token: string | null) {
  const auth = {
    accessToken: vi.fn(async () => token),
    refuse: vi.fn(async () => undefined),
    access: { set: vi.fn() },
  };
  const router = { navigateByUrl: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      { provide: Auth, useValue: auth },
      { provide: Router, useValue: router },
    ],
  });
  return {
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
    auth,
    router,
  };
}

/** The request leaves after the token is read (a promise), so wait a tick before expecting it. */
const tick = () => new Promise((resolve) => setTimeout(resolve));

describe('authInterceptor', () => {
  it('sends the token to the packs service', async () => {
    const { http, backend } = setup('token-1');
    const answer = firstValueFrom(http.post('/api/suggest', {}));
    await tick();

    const request = backend.expectOne('/api/suggest');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-1');
    request.flush({});
    await answer;
  });

  it('never sends the token to the CDN', async () => {
    const { http, backend } = setup('token-1');
    const answer = firstValueFrom(http.get('https://cdn.test/content/manifest.json'));

    const request = backend.expectOne('https://cdn.test/content/manifest.json');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
    await answer;
  });

  it('signs out and goes to the sign in page on 401', async () => {
    const { http, backend, auth, router } = setup('expired');
    const answer = firstValueFrom(http.post('/api/suggest', {})).catch((error) => error);
    await tick();

    backend.expectOne('/api/suggest').flush(null, { status: 401, statusText: 'Unauthorized' });
    expect((await answer).status).toBe(401);
    await tick();
    expect(auth.refuse).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/sign-in');
  });

  it('shows the not invited page on 403', async () => {
    const { http, backend, auth, router } = setup('token-1');
    const answer = firstValueFrom(http.post('/api/suggest', {})).catch((error) => error);
    await tick();

    backend.expectOne('/api/suggest').flush(null, { status: 403, statusText: 'Forbidden' });
    expect((await answer).status).toBe(403);
    expect(auth.access.set).toHaveBeenCalledWith('not_invited');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/not-invited');
  });

  it('tells a wrong sign in method from an account that is not invited', async () => {
    const { http, backend, auth } = setup('token-1');
    const answer = firstValueFrom(http.post('/api/suggest', {})).catch((error) => error);
    await tick();

    backend
      .expectOne('/api/suggest')
      .flush({ detail: 'Sign in with Google' }, { status: 403, statusText: 'Forbidden' });
    await answer;
    expect(auth.access.set).toHaveBeenCalledWith('wrong_method');
  });

  it('leaves the answers of a request marked ANSWERED_BY_CALLER to its caller', async () => {
    const { http, backend, auth, router } = setup('token-1');
    const context = new HttpContext().set(ANSWERED_BY_CALLER, true);
    const answer = firstValueFrom(http.get('/api/me', { context })).catch((error) => error);
    await tick();

    backend.expectOne('/api/me').flush(null, { status: 403, statusText: 'Forbidden' });
    await answer;
    expect(auth.access.set).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
