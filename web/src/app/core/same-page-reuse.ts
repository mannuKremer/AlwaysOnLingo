import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

/**
 * Keeps a page on screen when the address moves between two routes of that page, marked with the
 * same `data.page`. A new chat at /chat becomes /conversations/:id with its first answer: the page,
 * its list and the words landing in it must stay, not be drawn again from scratch.
 *
 * Angular keeps a page only while the route stays the same one; this widens it to the same page.
 */
@Injectable({ providedIn: 'root' })
export class SamePageReuse extends BaseRouteReuseStrategy {
  override shouldReuseRoute(
    future: ActivatedRouteSnapshot,
    current: ActivatedRouteSnapshot,
  ): boolean {
    const page = future.data['page'];
    return (
      super.shouldReuseRoute(future, current) ||
      (page !== undefined && page === current.data['page'])
    );
  }
}
