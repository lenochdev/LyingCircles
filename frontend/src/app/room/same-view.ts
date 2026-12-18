import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { Toggle } from './toggle';

/** Lets hosts choose whether the circle looks the same for everybody. */
@Component({
  selector: 'app-same-view',
  imports: [Toggle, TranslatePipe],
  template: `
    <app-toggle
      [text]="'room.sameView.text' | translate"
      [hint]="'room.sameView.hint' | translate"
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
