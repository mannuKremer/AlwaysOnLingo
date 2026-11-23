import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, isBlocked } from './auth';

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
  return isBlocked(access) ? router.parseUrl('/not-invited') : true;
};

/** The landing page, only while signed out: a signed in visitor goes straight to the chat. */
export const landingGuard: CanActivateFn = async () => {
  // inject() only works before the first await, while the guard is still in its injection context.
  const auth = inject(Auth);
  const router = inject(Router);
  return (await auth.ready()) ? router.parseUrl('/chat') : true;
};

/** The sign in page, only while signed out. */
export const signedOutGuard: CanActivateFn = async () => {
  // inject() only works before the first await, while the guard is still in its injection context.
  const auth = inject(Auth);
  const router = inject(Router);
  return (await auth.ready()) ? router.parseUrl('/chat') : true;
};

/** The not invited page, only for a signed in user the service refused. */
export const notInvitedGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!(await auth.ready())) {
    return router.parseUrl('/sign-in');
  }
  return isBlocked(await auth.checkAccess()) ? true : router.parseUrl('/chat');
};
