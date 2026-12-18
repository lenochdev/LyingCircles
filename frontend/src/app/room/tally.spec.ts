import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n';
import { provideTestI18n } from '../core/i18n.testing';
import { tally } from './tally';

describe('tally', () => {
  const name = (id: string) => id.toUpperCase();
  let i18n: I18n;

  beforeEach(async () => {
    localStorage.setItem('lying-circles:lang', 'en');
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    i18n = TestBed.inject(I18n);
    await i18n.load();
  });

  afterEach(() => localStorage.clear());

  it('lists who got most votes first', () => {
    expect(tally({ a: 'b', b: 'c', c: 'b' }, name, i18n)).toEqual([
      'B: 2 votes (A, C)',
      'C: 1 vote (B)',
    ]);
  });

  it('says so if nobody has voted', () => {
    expect(tally({}, name, i18n)).toEqual(['Nobody has voted.']);
  });

  it('speaks German as well', () => {
    i18n.set('de');
    expect(tally({ a: 'b', b: 'c', c: 'b' }, name, i18n)).toEqual([
      'B: 2 Stimmen (A, C)',
      'C: 1 Stimme (B)',
    ]);
    expect(tally({}, name, i18n)).toEqual(['Niemand hat gewählt.']);
  });
});
