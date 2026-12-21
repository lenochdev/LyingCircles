import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts, PUBLIC } from './contacts';
import { clockTime } from './conversations';
import { Messages } from './messages';

/**
 * The chat of everybody at the table: the players and the leaders write to all of
 * them, and the gallery reads along. Players write there when they may speak.
 */
@Component({
  selector: 'app-public-chat',
  imports: [Messages],
  template: `
    <app-messages
      [conversation]="key"
      [partner]="i18n.t('room.contact.publicChat.partner')"
      [lines]="lines()"
      [readOnly]="store.inGallery()"
      [problem]="problem()"
      (sent)="contacts.sendToEverybody($event)"
      (read)="markRead()"
    />
    <p class="text-muted mt-2 text-sm text-pretty">
      {{ i18n.t('room.contact.publicChat.readers') }}
    </p>
  `,
  host: { class: 'flex flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicChat {
  protected readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  protected readonly i18n = inject(I18n);

  protected readonly key = PUBLIC;
  protected readonly lines = computed(() => {
    const you = this.store.state()?.you.id;
    const lang = this.i18n.lang();
    return this.contacts.public().map((message) => ({
      text: message.text,
      own: message.from === you,
      caption:
        message.from === you
          ? clockTime(message.at, lang)
          : `${this.store.name(message.from)}, ${clockTime(message.at, lang)}`,
    }));
  });
  /** Players write to everybody only when they may speak, not at night. */
  protected readonly problem = computed(() =>
    this.store.isLeader() || this.store.inGallery() || this.contacts.allowed()?.publicChat !== false
      ? null
      : this.i18n.t('room.contact.publicChat.notNow'),
  );

  protected markRead(): void {
    const last = this.contacts.public().at(-1);
    if (last) this.contacts.markRead(PUBLIC, last.at);
  }
}
