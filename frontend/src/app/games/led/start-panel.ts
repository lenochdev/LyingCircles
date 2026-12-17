import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SettingsButton } from '../../room/settings';
import { Led } from './led';
import { RoleChoice } from './role-choice';

/** Where the leaders draw who gets which role and start the game. */
@Component({
  selector: 'app-start-panel',
  imports: [SettingsButton],
  template: `
    <section class="panel" aria-labelledby="start-title">
      <h2 id="start-title" class="panel-title">Partie</h2>
      <p class="mb-3 text-pretty">
        {{ led.set()?.name }}: {{ roles.total() }} Rollen für {{ led.players().length }} Personen
        gewählt.
      </p>
      <app-settings-button text="Spiel und Rollen wählen" />
      <div class="mt-2 grid grid-cols-2 gap-2">
        <button type="button" class="btn" [disabled]="!roles.canDeal()" (click)="roles.deal()">
          {{ roles.dealt() ? 'Neu auslosen' : 'Auslosen' }}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="!roles.dealt()"
          (click)="store.send({ type: 'start' })"
        >
          Partie beginnen
        </button>
      </div>
      <p class="text-muted mt-2 text-sm text-pretty">
        Nach dem Auslosen kannst du einzelne Rollen ändern, indem du jemanden im Kreis auswählst.
        Verteilt werden sie erst mit „Partie beginnen“. Was du danach änderst, bleibt bei der
        Spielleitung.
      </p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartPanel {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  protected readonly roles = inject(RoleChoice);
}
