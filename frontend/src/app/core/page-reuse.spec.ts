import { ActivatedRouteSnapshot, Params, Route } from '@angular/router';
import { PageReuse } from './page-reuse';

describe('PageReuse', () => {
  const room: Route = { path: 'r/:code' };
  const at = (routeConfig: Route, params: Params) =>
    ({ routeConfig, params }) as unknown as ActivatedRouteSnapshot;
  const reuse = new PageReuse();

  it('keeps the page of the same room', () => {
    expect(reuse.shouldReuseRoute(at(room, { code: 'a' }), at(room, { code: 'a' }))).toBe(true);
  });

  it('makes a new page for another room', () => {
    expect(reuse.shouldReuseRoute(at(room, { code: 'b' }), at(room, { code: 'a' }))).toBe(false);
  });

  it('makes a new page for another route', () => {
    expect(reuse.shouldReuseRoute(at({ path: '' }, {}), at(room, {}))).toBe(false);
  });
});
