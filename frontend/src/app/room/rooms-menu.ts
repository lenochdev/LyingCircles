import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideDoorOpen } from '@lucide/angular';
import { RoomStore } from '../core/room-store';
import { Contacts } from './contact/contacts';
import { TalkStatus } from './contact/talk-status';
import { Talks, seesTalks } from './contact/talks';
import { Menu } from './menu';
import { Spaces } from './spaces';

/**
 * Rooms and talks alone behind a door. On wide screens it is in the middle of the
 * left side, see board.ts, otherwise in the corner with the other menus. The number
 * on it says how many talks you know of.
 */
@Component({
  selector: 'app-rooms-menu',
  imports: [Menu, Spaces, TalkStatus, Talks],
  template: `
    @if (shown()) {
      <app-menu
        class="xl:fixed xl:top-1/2 xl:left-4 xl:z-10 xl:-translate-y-1/2"
        name="rooms"
        [label]="label()"
        [icon]="icon"
        [left]="true"
        [badge]="talks() || undefined"
        [status]="status()"
      >
        <app-talk-status class="panel" />
        <app-talks />
        @if (spaces()) {
          <app-spaces [relevant]="relevant()" [confined]="confined()" />
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomsMenu {
  private readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);

  /** Whether the game has rooms to go to. */
  readonly spaces = input(true);
  /** See spaces.ts. */
  readonly relevant = input<(id: string) => boolean>(() => true);
  readonly confined = input<string | null>(null);

  protected readonly icon = LucideDoorOpen;
  protected readonly talks = computed(() => this.store.state()?.talks?.length ?? 0);
  private readonly talking = computed(
    () => seesTalks(this.store) || !!this.contacts.partner() || !!this.contacts.invited(),
  );
  protected readonly shown = computed(() => this.spaces() || this.talking());
  protected readonly label = computed(() => {
    if (!this.talking()) return 'Räume';
    return this.spaces() ? 'Räume und Einzelgespräche' : 'Einzelgespräche';
  });
  protected readonly status = computed(() => {
    const n = this.talks();
    if (!n) return '';
    return n === 1 ? 'ein laufendes Einzelgespräch' : `${n} laufende Einzelgespräche`;
  });
}
