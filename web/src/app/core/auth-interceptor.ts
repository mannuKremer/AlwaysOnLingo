import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { config } from '../config';
import { Auth } from './auth';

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
      // /me is asked by the guards, which decide the screen themselves.
      if (error instanceof HttpErrorResponse && !request.url.endsWith('/me')) {
        if (error.status === 401) {
          auth.signOut().then(() => router.navigateByUrl('/sign-in'));
        } else if (error.status === 403) {
          auth.access.set('not_invited');
          router.navigateByUrl('/not-invited');
        }
      }
      return throwError(() => error);
    }),
  );
};
