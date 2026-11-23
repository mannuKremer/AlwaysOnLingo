import { Routes } from '@angular/router';
import { NotInvitedPage } from './auth/not-invited-page';
import { SignInPage } from './auth/sign-in-page';
import { ChatPage } from './chat/chat-page';
import { invitedGuard, landingGuard, notInvitedGuard, signedOutGuard } from './core/auth-guards';
import { LandingPage } from './landing/landing-page';
import { PrivacyPage } from './privacy-page';

// `/` is the landing page for visitors who are not signed in; signed in, it opens `/chat`.
// `/chat` is a new chat; the first answer moves it to `/conversations/:id`, where it survives a reload.
export const routes: Routes = [
  { path: '', component: LandingPage, canActivate: [landingGuard] },
  { path: 'chat', component: ChatPage, canActivate: [invitedGuard] },
  { path: 'conversations/:id', component: ChatPage, canActivate: [invitedGuard] },
  { path: 'sign-in', component: SignInPage, canActivate: [signedOutGuard] },
  { path: 'not-invited', component: NotInvitedPage, canActivate: [notInvitedGuard] },
  { path: 'privacy', component: PrivacyPage },
  { path: '**', redirectTo: '' },
];
