import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideAsterisk, LucideDynamicIcon } from '@lucide/angular';
import { RoomStore } from '../core/room-store';
import { GamePicker } from './lobby/game-picker';
import { Hosts } from './lobby/hosts';
import { Seats } from './lobby/seats';
import { Menu } from './menu';
import { SameView } from './same-view';

const ICON = LucideAsterisk;
const NAME = 'settings';

/** Everything hosts can set up. The content is what only the current game has. */
@Component({
  selector: 'app-settings',
  imports: [GamePicker, Hosts, Menu, SameView, Seats],
  template: `
    <app-menu [name]="name" label="Einstellungen zum Spiel" [icon]="icon">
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
    </app-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  private readonly store = inject(RoomStore);

  protected readonly icon = ICON;
  protected readonly name = NAME;
  protected readonly inLobby = computed(() => this.store.state()?.stage === 'lobby');
}

/** Opens the settings from somewhere else on the page. */
@Component({
  selector: 'app-settings-button',
  imports: [LucideDynamicIcon],
  template: `
    <button type="button" class="btn w-full" aria-haspopup="dialog" [attr.popovertarget]="name">
      <svg [lucideIcon]="icon" size="20"></svg>
      {{ text() }}
    </button>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsButton {
  readonly text = input.required<string>();

  protected readonly icon = ICON;
  protected readonly name = NAME;
}
