import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../core/room-store';

/** Lets hosts choose whether the circle looks the same for everybody. */
@Component({
  selector: 'app-same-view',
  template: `
    <label class="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        class="accent-lamp mt-1 size-4 shrink-0"
        [checked]="store.state()?.sameView"
        (change)="store.send({ type: 'setSameView', on: !store.state()?.sameView })"
      />
      <span>
        Gleiche Ansicht für alle
        <span class="text-muted block text-sm text-pretty">
          Der Kreis steht bei allen gleich und dreht sich nie. Sonst sieht jede Person sich selbst
          unten.
        </span>
      </span>
    </label>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SameView {
  protected readonly store = inject(RoomStore);
}
