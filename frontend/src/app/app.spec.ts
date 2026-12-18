import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { provideTestI18n } from './core/i18n.testing';

describe('App', () => {
  it('shows the start page', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideTestI18n()] });
    const harness = await RouterTestingHarness.create('/');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Lying Circles');
  });
});
