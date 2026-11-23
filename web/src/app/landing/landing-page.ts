import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Badger } from '../badger/badger';

/**
 * The front door at `/` for visitors who are not signed in: what the product is, in the calm style
 * of the site with the badger a little more playful. Signed in visitors never see it (landingGuard).
 */
@Component({
  selector: 'app-landing-page',
  imports: [Badger, RouterLink],
  host: { class: 'block h-full overflow-y-auto' },
  templateUrl: './landing-page.html',
})
export class LandingPage {}
