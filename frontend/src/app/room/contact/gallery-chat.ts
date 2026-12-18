import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts, GALLERY } from './contacts';
import { clockTime } from './conversations';
import { Messages } from './messages';

/** The chat of everybody in the gallery, which the leaders of a game read and write too. */
@Component({
  selector: 'app-gallery-chat',
  imports: [Messages],
  template: `
    <app-messages
      [conversation]="key"
      [partner]="i18n.t('room.contact.gallery.name')"
      [lines]="lines()"
      (sent)="contacts.sendToGallery($event)"
      (read)="markRead()"
    />
    <p class="text-muted mt-2 text-sm text-pretty">{{ note() }}</p>
  `,
  host: { class: 'flex flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryChat {
  private readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  protected readonly i18n = inject(I18n);

  protected readonly key = GALLERY;
  protected readonly lines = computed(() => {
    const you = this.store.state()?.you.id;
    const lang = this.i18n.lang();
    return this.contacts.gallery().map((message) => ({
      text: message.text,
      own: message.from === you,
      caption:
        message.from === you
          ? clockTime(message.at, lang)
          : `${this.store.name(message.from)}, ${clockTime(message.at, lang)}`,
    }));
  });
  protected readonly note = computed(() =>
    this.i18n.t('room.contact.gallery.readers', { led: String(!!this.store.kind()?.led) }),
  );

  protected markRead(): void {
    const last = this.contacts.gallery().at(-1);
    if (last) this.contacts.markRead(GALLERY, last.at);
  }
}
