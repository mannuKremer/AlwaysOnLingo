import { Routes } from '@angular/router';
import { NotInvitedPage } from './auth/not-invited-page';
import { SignInPage } from './auth/sign-in-page';
import { ChatPage } from './chat/chat-page';
import { invitedGuard, notInvitedGuard, signedOutGuard } from './core/auth-guards';
import { PrivacyPage } from './privacy-page';

// `/c/:id` is ready for saved conversations; until the service keeps them, both show the current chat.
export const routes: Routes = [
  { path: '', component: ChatPage, canActivate: [invitedGuard] },
  { path: 'c/:id', component: ChatPage, canActivate: [invitedGuard] },
  { path: 'sign-in', component: SignInPage, canActivate: [signedOutGuard] },
  { path: 'not-invited', component: NotInvitedPage, canActivate: [notInvitedGuard] },
  { path: 'privacy', component: PrivacyPage },
  { path: '**', redirectTo: '' },
];
