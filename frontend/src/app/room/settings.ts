import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideAsterisk } from '@lucide/angular';
import { RoomStore } from '../core/room-store';
import { GamePicker } from './lobby/game-picker';
import { Hosts } from './lobby/hosts';
import { Seats } from './lobby/seats';
import { Menu } from './menu';
import { SameView } from './same-view';

/**
 * Everything hosts can set up, and the buttons to start and end a game, which
 * are marked with foot. The other content is what only the current game has.
 */
@Component({
  selector: 'app-settings',
  imports: [GamePicker, Hosts, Menu, SameView, Seats],
  template: `
    <app-menu name="settings" label="Einstellungen zum Spiel" [icon]="icon">
      @if (inLobby()) {
        <app-game-picker />
      }
      <ng-content />
      @if (inLobby()) {
        <app-seats />
        <app-hosts />
      } @else {
        <section class="panel" aria-labelledby="view-title">
          <h2 id="view-title" class="panel-title">Ansicht</h2>
          <app-same-view />
        </section>
      }
      <ng-content select="[foot]" ngProjectAs="[foot]" />
    </app-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  private readonly store = inject(RoomStore);

  protected readonly icon = LucideAsterisk;
  protected readonly inLobby = computed(() => this.store.state()?.stage === 'lobby');
}
