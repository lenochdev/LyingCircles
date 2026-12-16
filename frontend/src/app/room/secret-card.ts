import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RoomStore } from '../core/room-store';

/** Something only you may see. Covering it also hides secrets elsewhere. */
@Component({
  selector: 'app-secret-card',
  template: `
    <section class="panel" aria-labelledby="secret-title">
      <div class="flex items-center justify-between">
        <h2 id="secret-title" class="text-lg font-semibold">{{ title() }}</h2>
        <button
          type="button"
          class="btn btn-quiet text-sm"
          [attr.aria-expanded]="!store.covered()"
          (click)="store.covered.set(!store.covered())"
        >
          {{ store.covered() ? 'Aufdecken' : 'Verdecken' }}
        </button>
      </div>
      @if (!store.covered()) {
        <ng-content />
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretCard {
  protected readonly store = inject(RoomStore);

  readonly title = input.required<string>();
}
