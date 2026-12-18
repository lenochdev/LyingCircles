import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import {
  TranslateLoader,
  provideTranslateCompiler,
  provideTranslateLoader,
  provideTranslateService,
} from '@ngx-translate/core';
import { TranslateMessageFormatCompiler } from 'ngx-translate-messageformat-compiler';
import { of } from 'rxjs';
import de from '../../../public/i18n/de.json';
import en from '../../../public/i18n/en.json';
import { I18n } from './i18n';

/** The texts of public/i18n for tests, there at once. */
export const TEST_TEXTS = { en, de };

class FileLoader implements TranslateLoader {
  getTranslation(lang: string) {
    return of(lang === 'de' ? de : en);
  }
}

/** Provides the texts of the page in tests, as provideI18n() does in the app. */
export function provideTestI18n(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideTranslateService({
      loader: provideTranslateLoader(FileLoader),
      compiler: provideTranslateCompiler(TranslateMessageFormatCompiler),
    }),
    provideAppInitializer(() => inject(I18n).load()),
  ]);
}
