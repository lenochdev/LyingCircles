import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  DOCUMENT,
  EnvironmentProviders,
  Injectable,
  Pipe,
  PipeTransform,
  Signal,
  computed,
  effect,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  signal,
} from '@angular/core';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  TranslateService,
  provideMissingTranslationHandler,
  provideTranslateCompiler,
  provideTranslateService,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { TranslateMessageFormatCompiler } from 'ngx-translate-messageformat-compiler';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { readStorage, writeStorage } from './storage';

/**
 * Every text of the page is in one file per language, public/i18n/<lang>.json, as ICU
 * messages: "Hello {name}", "{count, plural, one {# vote} other {# votes}}". Templates
 * show them with {{ 'home.open' | translate }}, code with I18n.t(). The server
 * names messages of the same files by key, see internal/text in the backend.
 *
 * The page loads the files when it starts, from TEXTS_URL. Point it elsewhere to
 * load the texts from another place.
 */
export const TEXTS_URL = 'i18n/';

export const LANGS = ['en', 'de'] as const;
export type Lang = (typeof LANGS)[number];

/** The names of the languages, each in its own language. */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch' };

/**
 * Something to read that comes from the server or with data. Either a message of the
 * catalog, named by key and filled in with args, or a text that brings its own
 * translations, such as a role of a role set. A text without a translation is shown
 * in English.
 */
export interface Text {
  key?: string;
  args?: Readonly<Record<string, Arg>>;
  en?: string;
  de?: string;
}

/** A value to fill into a message: a name, a number or another text. */
export type Arg = string | number | Text;

const KEY = 'lying-circles:lang';
const CHARACTERS_KEY = 'lying-circles:characters';

/**
 * The language each person reads the page in, and the one of the characters of a
 * role set, which can be another. Both are remembered in the browser.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly translate = inject(TranslateService);

  /** The language of the page. It changes once the texts of the new one are there. */
  readonly lang: Signal<Lang> = computed(() => {
    const lang = this.translate.currentLang();
    return isLang(lang) ? lang : 'en';
  });

  private readonly chosenCharacters = signal<Lang | undefined>(savedCharacters());
  /**
   * The language of the characters: their names, abilities and reminders, and all
   * else a role set says, such as its groups and its words. Until somebody
   * chooses one, the language of the page.
   */
  readonly characters: Signal<Lang> = computed(() => this.chosenCharacters() ?? this.lang());

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    effect(() => (root.lang = this.lang()));
  }

  /** Loads English, which fills gaps, and the language of the person. It never fails. */
  load(): Promise<unknown> {
    const safe = <T>(obs: ReturnType<TranslateService['use']>) =>
      obs.pipe(
        catchError((error: unknown) => {
          console.error('The texts of the page could not be loaded.', error);
          return of(null as T);
        }),
      );
    return firstValueFrom(
      forkJoin([
        safe(this.translate.setFallbackLang('en')),
        safe(this.translate.use(initialLang())),
      ]),
    );
  }

  set(lang: Lang): void {
    this.translate.use(lang).subscribe({
      next: () => writeStorage(KEY, lang),
      error: () => undefined,
    });
  }

  setCharacters(lang: Lang): void {
    this.chosenCharacters.set(lang);
    writeStorage(CHARACTERS_KEY, lang);
  }

  /** The message key, filled in with args, in the language of the page. In computed() it follows the language. */
  t(key: string, args?: Readonly<Record<string, Arg>>): string {
    this.lang();
    return this.translate.instant(key, args && this.fill(args)) as string;
  }

  /** The messages key.1, key.2, … in order, as many as the files have, such as rules. */
  list(key: string): string[] {
    this.lang();
    const out: string[] = [];
    for (let i = 1; this.translate.hasTranslationKey(`${key}.${i}`); i++) {
      out.push(this.t(`${key}.${i}`));
    }
    return out;
  }

  /** A text of the server or of data in the language of the page. */
  local(text: Text | string | null | undefined): string {
    return this.pick(text, this.lang());
  }

  /**
   * A text of a role set in the language of the characters, see characters. A
   * message of the catalog is still in the language of the page.
   */
  character(text: Text | string | null | undefined): string {
    return this.pick(text, this.characters());
  }

  private pick(text: Text | string | null | undefined, lang: Lang): string {
    if (!text) return '';
    if (typeof text === 'string') return text;
    if (text.key) return this.t(text.key, text.args);
    return text[lang] || text.en || '';
  }

  private fill(args: Readonly<Record<string, Arg>>): Record<string, string | number> {
    const out: Record<string, string | number> = {};
    for (const [name, value] of Object.entries(args)) {
      out[name] = typeof value === 'object' ? this.local(value) : value;
    }
    return out;
  }
}

export function isLang(value: unknown): value is Lang {
  return LANGS.includes(value as Lang);
}

/** The language of the characters somebody has chosen, if any. */
function savedCharacters(): Lang | undefined {
  const saved = readStorage(CHARACTERS_KEY);
  return isLang(saved) ? saved : undefined;
}

/** The saved language, else the first one of the browser that the page has, else English. */
function initialLang(): Lang {
  const saved = readStorage(KEY);
  if (isLang(saved)) return saved;
  const wanted = navigator.languages?.length ? navigator.languages : [navigator.language];
  return wanted.map((tag) => tag.slice(0, 2).toLowerCase()).find(isLang) ?? 'en';
}

/** Says once in the console which key no file has, and shows the key. */
class WarnMissing implements MissingTranslationHandler {
  private readonly warned = new Set<string>();

  handle({ key }: MissingTranslationHandlerParams): string {
    if (!this.warned.has(key)) {
      this.warned.add(key);
      console.warn(`No text for ${key}`);
    }
    return key;
  }
}

/** The texts of the page, loaded from TEXTS_URL before the page shows. */
export function provideI18n(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withFetch()),
    provideTranslateService({
      loader: provideTranslateHttpLoader({ prefix: TEXTS_URL, suffix: '.json' }),
      compiler: provideTranslateCompiler(TranslateMessageFormatCompiler),
      missingTranslationHandler: provideMissingTranslationHandler(WarnMissing),
    }),
    provideAppInitializer(() => inject(I18n).load()),
  ]);
}

/** Shows a text of the server or of data in the language of the page: {{ role.name | local }}. */
@Pipe({ name: 'local', pure: false })
export class LocalPipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(text: Text | string | null | undefined): string {
    return this.i18n.local(text);
  }
}

/** Shows a text of a role set in the language of the characters: {{ role.name | character }}. */
@Pipe({ name: 'character', pure: false })
export class CharacterPipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(text: Text | string | null | undefined): string {
    return this.i18n.character(text);
  }
}
