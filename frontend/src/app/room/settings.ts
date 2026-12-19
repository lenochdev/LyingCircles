import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideAsterisk } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { GamePicker } from './lobby/game-picker';
import { Hosts } from './lobby/hosts';
import { Seats } from './lobby/seats';
import { Menu } from './menu';
import { SameView } from './same-view';

/**
 * The menus of the hosts. In the lobby they choose the game and the seats in menus
 * of their own, and in games with a game master the seats during the game too, and a game can add one that is marked with menu. The last one has
 * everything else and the buttons to start and end a game, which are marked with
 * foot. Its other content is what only the current game has.
 */
@Component({
  selector: 'app-settings',
  imports: [GamePicker, Hosts, Menu, SameView, Seats, TranslatePipe],
  template: `
    @if (inLobby()) {
      <app-game-picker />
    }
    <ng-content select="[menu]" />
    @if (seats()) {
      <app-seats />
    }
    <app-menu name="settings" [label]="'room.settings.label' | translate" [icon]="icon">
      <ng-content />
      @if (inLobby()) {
        <app-hosts />
      } @else {
        <section class="panel" aria-labelledby="view-title">
          <h2 id="view-title" class="panel-title">{{ 'room.settings.view' | translate }}</h2>
          <app-same-view />
        </section>
      }
      <ng-content select="[foot]" ngProjectAs="[foot]" />
    </app-menu>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  private readonly store = inject(RoomStore);

  protected readonly icon = LucideAsterisk;
  protected readonly inLobby = computed(() => this.store.state()?.stage === 'lobby');
  /** In games with a game master, seats are added during the game too. */
  protected readonly seats = computed(
    () => this.inLobby() || (this.store.state()?.stage === 'running' && !!this.store.kind()?.led),
  );
}
