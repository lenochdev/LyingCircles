import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { RoleChoice } from './role-choice';

/**
 * Starts the game once everybody has been handed their role, and hands them out
 * if that is all that is missing. While the last game is still on view, it clears
 * that first. Goes in the start menu, see StartMenu.
 */
@Component({
  selector: 'app-start-panel',
  imports: [TranslatePipe],
  template: `
    @if (led.aftermath()) {
      <p class="text-muted mb-2 text-sm text-pretty">
        {{ 'games.led.startPanel.aftermath' | translate }}
      </p>
      <button
        type="button"
        class="btn btn-primary w-full"
        (click)="led.send({ type: 'resetGame' })"
      >
        {{ 'games.led.startPanel.reset' | translate }}
      </button>
    } @else {
      @if (!roles.dealt()) {
        <p class="text-muted mb-2 text-sm text-pretty">
          {{ 'games.led.startPanel.missing' | translate }}
        </p>
      } @else if (!roles.handed()) {
        <p class="text-muted mb-2 text-sm text-pretty">
          {{ 'games.led.startPanel.handOut' | translate }}
        </p>
        <button
          type="button"
          class="btn btn-primary mb-2 w-full"
          (click)="led.send({ type: 'handOut' })"
        >
          {{ 'games.led.roleSetup.handOut' | translate }}
        </button>
      }
      <button
        type="button"
        class="btn w-full"
        popovertarget="start"
        popovertargetaction="hide"
        [class.btn-primary]="roles.handed()"
        [disabled]="!roles.handed()"
        (click)="store.send({ type: 'start' })"
      >
        {{ 'games.led.startPanel.start' | translate }}
      </button>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartPanel {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  protected readonly roles = inject(RoleChoice);
}
