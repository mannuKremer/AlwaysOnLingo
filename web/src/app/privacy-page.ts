import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * What the site keeps and sends, open to everyone (Google asks for it before an app leaves testing).
 * In English only for now: one text to keep correct, until the product settles.
 */
@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink],
  host: { class: 'block h-full overflow-y-auto px-4 py-10' },
  templateUrl: './privacy-page.html',
})
export class PrivacyPage {}
