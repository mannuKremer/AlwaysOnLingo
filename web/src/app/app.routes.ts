import { Routes } from '@angular/router';
import { environment } from '../environments/environment';
import { NotInvitedPage } from './auth/not-invited-page';
import { SignInPage } from './auth/sign-in-page';
import { ChatPage } from './chat/chat-page';
import { invitedGuard, landingGuard, notInvitedGuard, signedOutGuard } from './core/auth-guards';
import { HomePage } from './home/home-page';
import { LandingPage } from './landing/landing-page';
import { ListsPage } from './lists/lists-page';
import { PrivacyPage } from './privacy-page';

// `/` is the landing page for visitors who are not signed in; signed in, it opens `/home`.
// `/home` is Home, a mockup until there are saved lists to show.
// `/chat` is a new chat (the Create section); the first answer moves it to `/conversations/:id`, where it survives a reload.
// Both are the same page (data.page, SamePageReuse): the move keeps it on screen.
// `/lists` is My lists, a mockup until a list can be saved.
export const routes: Routes = [
  { path: '', component: LandingPage, canActivate: [landingGuard] },
  { path: 'home', component: HomePage, canActivate: [invitedGuard] },
  { path: 'chat', component: ChatPage, canActivate: [invitedGuard], data: { page: 'chat' } },
  {
    path: 'conversations/:id',
    component: ChatPage,
    canActivate: [invitedGuard],
    data: { page: 'chat' },
  },
  { path: 'lists', component: ListsPage, canActivate: [invitedGuard] },
  { path: 'sign-in', component: SignInPage, canActivate: [signedOutGuard] },
  { path: 'not-invited', component: NotInvitedPage, canActivate: [notInvitedGuard] },
  { path: 'privacy', component: PrivacyPage },
  // Learning pages, in development only, loaded lazily so they stay out of the main bundle.
  ...(environment.development
    ? [
        {
          path: 'learn/ag-ui',
          loadComponent: () => import('./learn/ag-ui-toy-page').then((page) => page.AgUiToyPage),
        },
        {
          path: 'learn/recorder',
          loadComponent: () =>
            import('./learn/recorder-toy-page').then((page) => page.RecorderToyPage),
        },
      ]
    : []),
  { path: '**', redirectTo: '' },
];
