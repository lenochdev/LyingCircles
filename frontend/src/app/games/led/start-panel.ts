import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../../core/room-store';
import { RoleChoice } from './role-choice';

/** Starts the game once everybody has a role. Goes in the foot of the settings. */
@Component({
  selector: 'app-start-panel',
  imports: [TranslatePipe],
  template: `
    @if (!roles.dealt()) {
      <p class="text-muted mb-2 text-sm text-pretty">
        {{ 'games.led.startPanel.missing' | translate }}
      </p>
    }
    <button
      type="button"
      class="btn btn-primary w-full"
      popovertarget="settings"
      popovertargetaction="hide"
      [disabled]="!roles.dealt()"
      (click)="store.send({ type: 'start' })"
    >
      {{ 'games.led.startPanel.start' | translate }}
    </button>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartPanel {
  protected readonly store = inject(RoomStore);
  protected readonly roles = inject(RoleChoice);
}
