import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LANGS, LANG_NAMES, Lang } from '../core/i18n';

/**
 * Lets everybody read the page in their own language, or with of="characters"
 * choose the language of the characters of a role set, which can be another.
 * Each language is named in itself.
 */
@Component({
  selector: 'app-language-picker',
  imports: [TranslatePipe],
  template: `
    <fieldset class="flex flex-wrap gap-1">
      <legend [class]="shown() ? 'text-muted mb-1 text-sm' : 'sr-only'">
        {{ legend() | translate }}
      </legend>
      @for (lang of langs; track lang) {
        <label
          class="has-checked:bg-raised has-checked:text-ink text-muted hover:text-ink has-focus-visible:outline-lamp flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg px-3 font-medium has-focus-visible:outline-2"
          [attr.lang]="lang"
        >
          <input
            type="radio"
            [name]="of() === 'characters' ? 'characters-lang' : 'lang'"
            class="sr-only"
            [value]="lang"
            [checked]="lang === current()"
            (change)="choose(lang)"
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
  private readonly i18n = inject(I18n);
  protected readonly langs = LANGS;
  protected readonly names = LANG_NAMES;

  /** Which language to choose: the one of the page, or the one of the characters. */
  readonly of = input<'page' | 'characters'>('page');
  /** Whether it says what it chooses, not only to screen readers. */
  readonly shown = input(false);

  protected readonly legend = computed(() =>
    this.of() === 'characters' ? 'home.languagePicker.characters' : 'home.languagePicker.legend',
  );
  protected readonly current = computed(() =>
    this.of() === 'characters' ? this.i18n.characters() : this.i18n.lang(),
  );

  protected choose(lang: Lang): void {
    if (this.of() === 'characters') this.i18n.setCharacters(lang);
    else this.i18n.set(lang);
  }
}
