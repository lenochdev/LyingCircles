import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideLanguages } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LANG_NAMES } from '../core/i18n';
import { LanguagePicker } from '../home/language-picker';
import { Menu } from './menu';

/** The language everybody reads the page in, behind a symbol in the corner. */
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
      <app-language-picker class="panel" />
    </app-menu>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageMenu {
  private readonly i18n = inject(I18n);

  protected readonly icon = LucideLanguages;
  protected readonly status = computed(() => LANG_NAMES[this.i18n.lang()]);
}
