import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideLanguages } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LANG_NAMES } from '../core/i18n';
import { LanguagePicker } from '../home/language-picker';
import { Menu } from './menu';

/**
 * The language everybody reads the page in, and the one of the characters, behind
 * a symbol in the corner.
 */
@Component({
  selector: 'app-language-menu',
  imports: [LanguagePicker, Menu, TranslatePipe],
  template: `
    <app-menu
      name="language"
      [label]="'room.languageMenu.label' | translate"
      [icon]="icon"
      [status]="status()"
    >
      <div class="panel space-y-3">
        <app-language-picker [shown]="true" />
        <app-language-picker of="characters" [shown]="true" />
      </div>
    </app-menu>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageMenu {
  private readonly i18n = inject(I18n);

  protected readonly icon = LucideLanguages;
  protected readonly status = computed(() => {
    const page = this.i18n.lang();
    const characters = this.i18n.characters();
    return page === characters
      ? LANG_NAMES[page]
      : this.i18n.t('room.languageMenu.mixed', {
          page: LANG_NAMES[page],
          characters: LANG_NAMES[characters],
        });
  });
}
