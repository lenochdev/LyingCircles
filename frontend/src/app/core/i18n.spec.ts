import { TestBed } from '@angular/core/testing';
import { computed } from '@angular/core';
import { I18n } from './i18n';
import { provideTestI18n } from './i18n.testing';

describe('I18n', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  async function create(languages: string[]): Promise<I18n> {
    vi.stubGlobal('navigator', { ...navigator, languages, language: languages[0] });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const i18n = TestBed.inject(I18n);
    await i18n.load();
    return i18n;
  }

  it('starts in the first language of the browser that the page has', async () => {
    expect((await create(['fr-FR', 'de-AT', 'en'])).lang()).toBe('de');
    expect((await create(['fr-FR'])).lang()).toBe('en');
  });

  it('remembers the choice and marks the page', async () => {
    const i18n = await create(['de']);
    i18n.set('en');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('en');
    expect((await create(['de'])).lang()).toBe('en');
  });

  it('fills in messages and follows the language', async () => {
    const i18n = await create(['en']);
    const taken = TestBed.runInInjectionContext(() =>
      computed(() => i18n.t('room.lobby.seats.taken', { taken: 1, all: 1 })),
    );
    expect(taken()).toBe('1 of 1 seat taken');
    i18n.set('de');
    expect(taken()).toBe('1 von 1 Platz besetzt');
  });

  it('lists numbered messages as far as the files go', async () => {
    const i18n = await create(['en']);
    const rules = i18n.list('games.wordspy.wordspyGame.rules');
    expect(rules.length).toBeGreaterThan(1);
    expect(rules).toEqual(rules.map((_, i) => i18n.t(`games.wordspy.wordspyGame.rules.${i + 1}`)));
    expect(i18n.list('games.wordspy.nothing')).toEqual([]);
  });

  it('shows texts of the server and of data in the language of the page', async () => {
    const i18n = await create(['de']);
    expect(i18n.local({ en: 'Seer', de: 'Seherin' })).toBe('Seherin');
    expect(i18n.local({ en: 'Ann' })).toBe('Ann');
    expect(i18n.local('Ann')).toBe('Ann');
    expect(i18n.local(null)).toBe('');
    expect(
      i18n.local({
        key: 'common.talkWith',
        args: { space: { en: 'Hall', de: 'Saal' }, name: 'Ann' },
      }),
    ).toBe('Saal mit Ann');
  });
});
