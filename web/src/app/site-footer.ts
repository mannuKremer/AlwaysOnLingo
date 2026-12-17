import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Badger } from './badger/badger';

/** The site's footer, once in the frame under every page but the chat: who we are and what every site links to. */
@Component({
  selector: 'app-site-footer',
  imports: [Badger, RouterLink],
  host: { class: 'block border-t border-line bg-surface' },
  templateUrl: './site-footer.html',
})
export class SiteFooter {
  protected readonly year = new Date().getFullYear();
}
