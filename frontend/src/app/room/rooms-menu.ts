import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideMessagesSquare } from '@lucide/angular';
import { I18n } from '../core/i18n';
import { RoomStore } from '../core/room-store';
import { Contacts } from './contact/contacts';
import { TalkStatus } from './contact/talk-status';
import { Talks, seesTalks } from './contact/talks';
import { Menu } from './menu';
import { Spaces } from './spaces';

/**
 * Rooms and talks alone behind a door, for the left edge of the board. The number
 * on it says how many talks you know of.
 */
@Component({
  selector: 'app-rooms-menu',
  imports: [Menu, Spaces, TalkStatus, Talks],
  template: `
    @if (shown()) {
      <app-menu
        name="rooms"
        edge="left"
        [label]="label()"
        [icon]="icon"
        [badge]="talks() || undefined"
        [status]="status()"
      >
        <app-talk-status class="panel" />
        <app-talks />
        @if (spaces()) {
          <app-spaces [relevant]="relevant()" [confined]="reason()" />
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

  protected readonly icon = LucideMessagesSquare;
  private readonly i18n = inject(I18n);
  protected readonly talks = computed(() => this.store.state()?.talks?.length ?? 0);
  /** Why you have to stay where you are: the gallery does, unless it may see everything. */
  protected readonly reason = computed(() =>
    this.store.inGallery() && !this.store.seesAll()
      ? this.i18n.t('room.roomsMenu.gallery')
      : this.confined(),
  );
  private readonly talking = computed(
    () => seesTalks(this.store) || !!this.contacts.talk() || this.contacts.invited().length > 0,
  );
  protected readonly shown = computed(() => this.spaces() || this.talking());
  protected readonly label = computed(() => {
    if (!this.talking()) return this.i18n.t('room.roomsMenu.rooms');
    return this.i18n.t(this.spaces() ? 'room.roomsMenu.both' : 'room.roomsMenu.talks');
  });
  protected readonly status = computed(() => {
    const n = this.talks();
    return n ? this.i18n.t('room.roomsMenu.running', { count: n }) : '';
  });
}
