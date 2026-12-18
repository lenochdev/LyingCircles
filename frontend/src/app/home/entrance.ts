import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Backdrop } from './backdrop';
import { LanguagePicker } from './language-picker';

/**
 * The layout of the pages before the table: an intro (mark it with intro) and a form, on a
 * picture. On wide screens the middle column stays empty so the logo in the picture shows. The
 * logo is 27 % as wide as the picture, which covers the screen: max(27vw, 48vh). The column is a
 * bit wider. The language is at the top right.
 */
@Component({
  selector: 'app-entrance',
  imports: [Backdrop, LanguagePicker],
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <!-- Only panels are on the picture, so it may stay bright. -->
    <app-backdrop src="/backgrounds/lying_circles_b.webp" [dim]="0.3" />
    <header class="flex justify-end p-4 pb-0 md:absolute md:inset-x-0 md:top-0 md:pb-4">
      <app-language-picker class="bg-panel rounded-lg p-1" />
    </header>
    <main
      class="mx-auto flex w-full flex-1 max-w-4xl flex-col justify-center gap-10 p-6 md:flex-row md:items-center wide:grid wide:max-w-none wide:grid-cols-[1fr_max(28vw,50vh)_1fr] wide:gap-6"
    >
      <div class="md:flex-1 bg-panel p-4 rounded-md wide:max-w-md wide:justify-self-end">
        <ng-content select="[intro]" />
      </div>
      <section
        class="panel w-full md:w-80 wide:col-start-3 wide:max-w-full wide:justify-self-start"
        [attr.aria-labelledby]="labelledBy()"
      >
        <ng-content />
      </section>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Entrance {
  /** The id of the form's heading, if it has one. */
  readonly labelledBy = input<string>();
}
