import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * What the site keeps and sends, open to everyone (Google asks for it before an app leaves testing).
 * Translated like the rest of the interface.
 */
@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink],
  host: { class: 'block h-full overflow-y-auto px-4 py-10' },
  templateUrl: './privacy-page.html',
})
export class PrivacyPage {}
