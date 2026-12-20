import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Something only you may see, such as your role. */
@Component({
  selector: 'app-secret-card',
  template: `
    <section class="panel" aria-labelledby="secret-title">
      <h2 id="secret-title" class="text-lg font-semibold">{{ title() }}</h2>
      <ng-content />
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretCard {
  readonly title = input.required<string>();
}
