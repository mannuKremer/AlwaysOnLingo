import { Routes } from '@angular/router';
import { ChatPage } from './chat/chat-page';

// `/c/:id` is ready for saved conversations; until the service keeps them, both show the current chat.
export const routes: Routes = [
  { path: '', component: ChatPage },
  { path: 'c/:id', component: ChatPage },
  { path: '**', redirectTo: '' },
];
