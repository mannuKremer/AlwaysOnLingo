import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from './auth';

/** The chat: signed in and invited. */
export const invitedGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!(await auth.ready())) {
    return router.parseUrl('/sign-in');
  }
  const access = await auth.checkAccess();
  if (!auth.session()) {
    return router.parseUrl('/sign-in');
  }
  return access === 'not_invited' ? router.parseUrl('/not-invited') : true;
};

/** The sign in page, only while signed out. */
export const signedOutGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  return (await auth.ready()) ? inject(Router).parseUrl('/') : true;
};

/** The not invited page, only for a signed in user the service refused. */
export const notInvitedGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!(await auth.ready())) {
    return router.parseUrl('/sign-in');
  }
  return (await auth.checkAccess()) === 'not_invited' ? true : router.parseUrl('/');
};
