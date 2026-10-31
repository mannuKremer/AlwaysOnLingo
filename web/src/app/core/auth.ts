import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthClient, Session } from '@supabase/auth-js';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { PacksApi } from './packs-api';

/**
 * What the service said about the signed in user; `unknown` until /me answers.
 * `wrong_method`: signed in another way than the service accepts (Google in production).
 */
export type Access = 'unknown' | 'invited' | 'not_invited' | 'wrong_method';

export function isBlocked(access: Access): boolean {
  return access === 'not_invited' || access === 'wrong_method';
}

/** Why the service answered 403. Its detail names the method it wants: 'Sign in with Google'. */
export function refusal(error: HttpErrorResponse): 'not_invited' | 'wrong_method' {
  const detail: unknown = error.error?.detail;
  return typeof detail === 'string' && detail.startsWith('Sign in with')
    ? 'wrong_method'
    : 'not_invited';
}

export const AUTH_STORAGE_KEY = 'alwaysonlingo.auth';

/**
 * Sign in through Supabase Auth: Google in production, a password for the local test user.
 * The browser only holds the session; the packs service checks the token and the invite list
 * on every request, so nothing here is a lock, only the screens that follow it.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(PacksApi);
  private readonly client = new AuthClient({
    url: `${environment.supabaseUrl}/auth/v1`,
    headers: { apikey: environment.supabasePublishableKey },
    storageKey: AUTH_STORAGE_KEY,
    flowType: 'pkce',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  });
  /** Resolves once the stored session is read and a Google redirect, if any, is exchanged. */
  private readonly started: Promise<void>;
  /** The /me request in flight, shared by guards that run at the same time. */
  private pendingAccess?: Promise<Access>;

  readonly session = signal<Session | null>(null);
  readonly email = computed(() => this.session()?.user.email ?? '');
  readonly access = signal<Access>('unknown');
  /** The service refused this account: not invited, or signed in the wrong way. */
  readonly blocked = computed(() => isBlocked(this.access()));
  /** Why the last sign in failed, shown on the sign in page. */
  readonly error = signal<string | null>(null);
  /** Supabase accepted the sign in but the service did not (401): shown on the sign in page. */
  readonly refused = signal(false);

  constructor() {
    if (!environment.supabasePublishableKey) {
      // Every call to Supabase Auth would fail; say so instead of failing quietly.
      this.error.set('Sign in is not configured: the Supabase publishable key is empty.');
    }
    this.started = this.client.initialize().then(({ error }) => {
      if (error) {
        this.error.set(error.message);
      }
    });
    this.client.onAuthStateChange((_, session) => {
      if (session?.user.id !== this.session()?.user.id) {
        this.access.set('unknown');
      }
      this.session.set(session);
    });
  }

  /** The current session, after the client has started. */
  async ready(): Promise<Session | null> {
    await this.started;
    const { data } = await this.client.getSession();
    return data.session;
  }

  /** A fresh access token for the service (refreshed when it is about to expire), or null. */
  async accessToken(): Promise<string | null> {
    return (await this.ready())?.access_token ?? null;
  }

  /** Asks the service once per user whether they are invited. A service that is down lets them in, and the chat says so. */
  async checkAccess(): Promise<Access> {
    if (this.access() !== 'unknown') {
      return this.access();
    }
    this.pendingAccess ??= this.askService().finally(() => (this.pendingAccess = undefined));
    return this.pendingAccess;
  }

  private async askService(): Promise<Access> {
    try {
      await firstValueFrom(this.api.me());
      this.access.set('invited');
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 403) {
        this.access.set(refusal(error));
      } else if (error instanceof HttpErrorResponse && error.status === 401) {
        await this.refuse();
      }
    }
    return this.access();
  }

  /** Leaves for Google and comes back to the chat with a code that the client exchanges for a session. */
  async signInWithGoogle(): Promise<void> {
    this.error.set(null);
    this.refused.set(false);
    const { error } = await this.client.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/` },
    });
    if (error) {
      this.error.set(error.message);
    }
  }

  /** Development only: the local test user. */
  async signInWithPassword(email: string, password: string): Promise<boolean> {
    this.error.set(null);
    this.refused.set(false);
    const { error } = await this.client.signInWithPassword({ email, password });
    if (error) {
      this.error.set(error.message);
    }
    return !error;
  }

  /** The service did not accept the session: sign out and say why on the sign in page. */
  async refuse(): Promise<void> {
    await this.signOut();
    this.refused.set(true);
  }

  /** Signs out of this browser only; other devices keep their sessions. The chat clears itself (ChatSession). */
  async signOut(): Promise<void> {
    await this.client.signOut({ scope: 'local' });
    this.session.set(null);
    this.access.set('unknown');
  }
}
