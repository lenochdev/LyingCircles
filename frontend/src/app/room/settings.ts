import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideSlidersHorizontal } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { GamePicker } from './lobby/game-picker';
import { Seats } from './lobby/seats';
import { Menu } from './menu';
import { SameView } from './same-view';

/**
 * The menus of the hosts, in the order in which a game is set up: the game, its
 * house rules, the seats, what a game adds that is marked with menu, such as the
 * roles, and last what is marked with start, see StartMenu. The house rules hold
 * what only the current game has, and during a game whether everybody sees the
 * same. The game and, in games without a game master, the seats are chosen in the
 * lobby only.
 */
@Component({
  selector: 'app-settings',
  imports: [GamePicker, Menu, SameView, Seats, TranslatePipe],
  template: `
    @if (inLobby()) {
      <app-game-picker />
    }
    <app-menu name="settings" [label]="'room.settings.label' | translate" [icon]="icon">
      <ng-content />
      @if (!inLobby()) {
        <section class="panel" aria-labelledby="view-title">
          <h2 id="view-title" class="panel-title">{{ 'room.settings.view' | translate }}</h2>
          <app-same-view />
        </section>
      }
    </app-menu>
    @if (seats()) {
      <app-seats />
    }
    <ng-content select="[menu]" />
    <ng-content select="[start]" />
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  private readonly store = inject(RoomStore);

  protected readonly icon = LucideSlidersHorizontal;
  protected readonly inLobby = computed(() => this.store.state()?.stage === 'lobby');
  /** In games with a game master, seats are added during the game too. */
  protected readonly seats = computed(
    () => this.inLobby() || (this.store.state()?.stage === 'running' && !!this.store.kind()?.led),
  );
}
