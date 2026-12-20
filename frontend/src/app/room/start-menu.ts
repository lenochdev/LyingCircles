import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucidePlay, LucideRotateCcw, LucideSquare } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { Menu } from './menu';

/**
 * The last menu of the hosts, for starting a game, stopping it, and what comes
 * after it. Its content is the panel of the game for it, such as HostPanel.
 */
@Component({
  selector: 'app-start-menu',
  imports: [Menu, TranslatePipe],
  template: `
    <app-menu
      name="start"
      [label]="label() || ('room.startMenu.label' | translate: { stage: stage() })"
      [icon]="icon()"
    >
      <section class="panel">
        <ng-content />
      </section>
    </app-menu>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartMenu {
  private readonly store = inject(RoomStore);

  /** What the game calls it, if it says something else than the usual. */
  readonly label = input('');

  protected readonly stage = computed(() => this.store.state()?.stage ?? 'lobby');
  protected readonly icon = computed(() => {
    switch (this.stage()) {
      case 'running':
        return LucideSquare;
      case 'ended':
        return LucideRotateCcw;
      default:
        return LucidePlay;
    }
  });
}
