import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/** Something only you may see. It can be covered, e.g. while sharing the screen. */
@Component({
  selector: 'app-secret-card',
  template: `
    <section class="panel" aria-labelledby="secret-title">
      <div class="flex items-center justify-between">
        <h2 id="secret-title" class="text-lg font-semibold">{{ title() }}</h2>
        <button
          type="button"
          class="btn btn-quiet text-sm"
          [attr.aria-expanded]="open()"
          (click)="toggle()"
        >
          {{ open() ? 'Verdecken' : 'Aufdecken' }}
        </button>
      </div>
      @if (open()) {
        <ng-content />
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretCard {
  readonly title = input.required<string>();

  protected readonly open = signal(true);

  protected toggle(): void {
    this.open.update((open) => !open);
  }
}
