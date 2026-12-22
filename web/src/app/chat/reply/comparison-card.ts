import { Component, input } from '@angular/core';
import { Comparison } from '../../api/types';

/** Words of the list that are easy to confuse, side by side, and when to use each. */
@Component({
  selector: 'app-comparison-card',
  templateUrl: './comparison-card.html',
})
export class ComparisonCard {
  readonly comparison = input.required<Comparison>();
}
