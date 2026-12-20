import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { BaseEvent, EventType } from '@ag-ui/client';
import { firstValueFrom, toArray } from 'rxjs';
import { Auth } from './auth';
import { ChatRuns } from './chat-runs';

function setup(token: string | null, response: Response) {
  const auth = {
    accessToken: vi.fn(async () => token),
    refuse: vi.fn(async () => undefined),
    access: { set: vi.fn() },
  };
  const router = { navigateByUrl: vi.fn() };
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
  TestBed.configureTestingModule({
    providers: [
      { provide: Auth, useValue: auth },
      { provide: Router, useValue: router },
    ],
  });
  return { runs: TestBed.inject(ChatRuns), fetch, auth, router };
}

/** A streamed answer: each event as one SSE frame. */
function stream(...events: object[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

const all = (events$: ReturnType<ChatRuns['start']>) => firstValueFrom(events$.pipe(toArray()));

describe('ChatRuns', () => {
  afterEach(() => vi.restoreAllMocks());

  it('starts a conversation with the token, the text and the settings', async () => {
    const { runs, fetch } = setup(
      'token-1',
      stream(
        { type: EventType.RUN_STARTED, threadId: 'new', runId: 'r1' },
        { type: EventType.RUN_FINISHED, threadId: 'new', runId: 'r1' },
      ),
    );

    const events = await all(
      runs.start('a new job', { target: 'ru', helper: 'he', level: 2, locale: 'he' }, 'r1'),
    );

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/conversations/runs');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-1');
    const input = JSON.parse(init?.body as string);
    expect(input.messages.at(-1)).toMatchObject({ role: 'user', content: 'a new job' });
    expect(input.forwardedProps).toEqual({ target: 'ru', helper: 'he', level: 2, locale: 'he' });
    expect(input.runId).toBe('r1');
    expect(events.map((event: BaseEvent) => event.type)).toEqual([
      EventType.RUN_STARTED,
      EventType.RUN_FINISHED,
    ]);
  });

  it('stops a run in the service with the token', async () => {
    const { runs, fetch } = setup('token-1', new Response(null, { status: 204 }));

    runs.stop('r1');
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/conversations/runs/r1');
    expect(init?.method).toBe('DELETE');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-1');
  });

  it('continues a conversation at its own path, as its own thread', async () => {
    const { runs, fetch } = setup(
      'token-1',
      stream(
        { type: EventType.RUN_STARTED, threadId: 'c1', runId: 'r1' },
        { type: EventType.RUN_FINISHED, threadId: 'c1', runId: 'r1' },
      ),
    );

    await all(runs.send('c1', 'more about money', { locale: 'he' }, 'r1'));

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/conversations/c1/runs');
    expect(JSON.parse(init?.body as string).threadId).toBe('c1');
  });

  it('fails like HttpClient when the quota is used up, with its Retry-After', async () => {
    const { runs } = setup(
      'token-1',
      new Response(JSON.stringify({ detail: 'Daily limit' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '120' },
      }),
    );

    const error = await all(
      runs.start('hi', { target: 'ru', helper: 'he', locale: 'he' }, 'r1'),
    ).catch((e) => e);

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(error.status).toBe(429);
    expect(error.headers.get('Retry-After')).toBe('120');
  });

  it('signs out and goes to the sign in page on 401, like the interceptor', async () => {
    const { runs, auth, router } = setup('expired', new Response(null, { status: 401 }));

    await all(runs.start('hi', { target: 'ru', helper: 'he', locale: 'he' }, 'r1')).catch(
      () => undefined,
    );
    await Promise.resolve();

    expect(auth.refuse).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/sign-in');
  });
});
