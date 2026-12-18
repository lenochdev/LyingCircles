import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LANGS, LANG_NAMES } from '../core/i18n';

/** Lets everybody read the page in their own language. Each one is named in itself. */
@Component({
  selector: 'app-language-picker',
  imports: [TranslatePipe],
  template: `
    <fieldset class="flex gap-1">
      <legend class="sr-only">{{ 'home.languagePicker.legend' | translate }}</legend>
      @for (lang of langs; track lang) {
        <label
          class="has-checked:bg-raised has-checked:text-ink text-muted hover:text-ink has-focus-visible:outline-lamp flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg px-3 font-medium has-focus-visible:outline-2"
          [attr.lang]="lang"
        >
          <input
            type="radio"
            name="lang"
            class="sr-only"
            [value]="lang"
            [checked]="lang === i18n.lang()"
            (change)="i18n.set(lang)"
          />
          {{ names[lang] }}
        </label>
      }
    </fieldset>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguagePicker {
  protected readonly i18n = inject(I18n);
  protected readonly langs = LANGS;
  protected readonly names = LANG_NAMES;
}
