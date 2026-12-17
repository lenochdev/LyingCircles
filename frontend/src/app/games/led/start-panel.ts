import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { RoleChoice } from './role-choice';

/** Draws who gets which role and starts the game. Goes in the foot of the settings. */
@Component({
  selector: 'app-start-panel',
  template: `
    <p class="text-muted mb-2 text-sm">
      {{ roles.total() }} Rollen für {{ led.players().length }} Personen gewählt.
    </p>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="btn" [disabled]="!roles.canDeal()" (click)="roles.deal()">
        {{ roles.dealt() ? 'Neu auslosen' : 'Auslosen' }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        popovertarget="settings"
        popovertargetaction="hide"
        [disabled]="!roles.dealt()"
        (click)="store.send({ type: 'start' })"
      >
        Partie beginnen
      </button>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartPanel {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  protected readonly roles = inject(RoleChoice);
}
