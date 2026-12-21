import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { provideTestI18n } from './core/i18n.testing';

describe('App', () => {
  // The start page is loaded lazily, and with it the icons, which takes a while in a test.
  it('shows the start page', { timeout: 30_000 }, async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideTestI18n()] });
    const harness = await RouterTestingHarness.create('/');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Lying Circles');
  });
});
