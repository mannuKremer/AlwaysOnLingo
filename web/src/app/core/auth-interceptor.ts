import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { config } from '../config';
import { Auth, refusal } from './auth';
import { ANSWERED_BY_CALLER } from './packs-api';

/**
 * Adds the Supabase access token to every request to the packs service (never to the CDN), and
 * follows the service's answer: 401 means the session is gone, 403 that the user is not invited.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(config.apiBaseUrl)) {
    return next(request);
  }
  const auth = inject(Auth);
  const router = inject(Router);

  return from(auth.accessToken()).pipe(
    switchMap((token) =>
      next(token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request),
    ),
    catchError((error: unknown) => {
      if (!request.context.get(ANSWERED_BY_CALLER)) {
        followRefusal(error, auth, router);
      }
      return throwError(() => error);
    }),
  );
};

/**
 * Follows the service's refusal: 401 means the session is gone, 403 that the user is not invited.
 * Shared by the interceptor and by the requests that do not go through HttpClient (ChatRuns).
 */
export function followRefusal(error: unknown, auth: Auth, router: Router): void {
  if (!(error instanceof HttpErrorResponse)) {
    return;
  }
  if (error.status === 401) {
    auth.refuse().then(() => router.navigateByUrl('/sign-in'));
  } else if (error.status === 403) {
    auth.access.set(refusal(error));
    router.navigateByUrl('/not-invited');
  }
}
