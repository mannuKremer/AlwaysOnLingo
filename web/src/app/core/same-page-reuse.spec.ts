import { ActivatedRouteSnapshot } from '@angular/router';
import { SamePageReuse } from './same-page-reuse';

const route = (path: string, data: object = {}) =>
  ({ routeConfig: { path }, data }) as unknown as ActivatedRouteSnapshot;

describe('SamePageReuse', () => {
  const reuse = new SamePageReuse();

  it('keeps the page between two routes of the same page', () => {
    const chat = route('chat', { page: 'chat' });
    const conversation = route('conversations/:id', { page: 'chat' });
    expect(reuse.shouldReuseRoute(conversation, chat)).toBe(true);
  });

  it('draws another page, or a page that is not marked, again', () => {
    expect(reuse.shouldReuseRoute(route('lists'), route('chat', { page: 'chat' }))).toBe(false);
    expect(reuse.shouldReuseRoute(route('lists'), route('home'))).toBe(false);
  });
});
