import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../core/room-store';
import { Toggle } from './toggle';

/** Lets hosts choose whether the circle looks the same for everybody. */
@Component({
  selector: 'app-same-view',
  imports: [Toggle],
  template: `
    <app-toggle
      text="Gleiche Ansicht für alle"
      hint="Der Kreis steht bei allen gleich und dreht sich nie. Sonst sieht jede Person sich selbst unten."
      [on]="store.state()?.sameView"
      (toggled)="store.send({ type: 'setSameView', on: $event })"
    />
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SameView {
  protected readonly store = inject(RoomStore);
}
