import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';
import { nameList } from './conversations';

/** Who wants to talk to you, alone or with others. It stays in view wherever you have scrolled. */
@Component({
  selector: 'app-invitations',
  imports: [TranslatePipe],
  template: `
    <ul
      aria-live="polite"
      [attr.aria-label]="'room.contact.invitations.list' | translate"
      class="space-y-2"
    >
      @for (invitation of invitations(); track invitation.person.id) {
        @let person = invitation.person;
        <li
          class="bg-ink text-night pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg px-4 py-2 shadow-lg"
        >
          <span class="mr-auto font-medium text-pretty">{{ invitation.text }}</span>
          <span class="flex gap-2">
            <button
              type="button"
              class="btn bg-night text-ink hover:bg-night/80"
              [attr.aria-label]="
                'room.contact.invitations.acceptWith' | translate: { name: person.name }
              "
              (click)="store.send({ type: 'acceptTalk', target: person.id })"
            >
              {{ 'room.contact.invitations.accept' | translate }}
            </button>
            <button
              type="button"
              class="btn border-night text-night hover:bg-night/10 border bg-transparent"
              [attr.aria-label]="
                'room.contact.invitations.declineWith' | translate: { name: person.name }
              "
              (click)="store.send({ type: 'declineTalk', target: person.id })"
            >
              {{ 'room.contact.invitations.decline' | translate }}
            </button>
          </span>
        </li>
      }
    </ul>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Invitations {
  protected readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** While you are in a talk, whoever you accept comes into it. */
  protected readonly invitations = computed(() => {
    const talking = !!this.contacts.talk();
    return this.contacts.invitations().map(({ person, others }) => ({
      person,
      text: talking
        ? this.i18n.t('room.contact.invitations.comesIn', { name: person.name })
        : others.length
          ? this.i18n.t('room.contact.invitations.join', {
              name: person.name,
              others: nameList(others, this.i18n.lang()),
            })
          : this.i18n.t('room.contact.invitations.wants', { name: person.name }),
    }));
  });
}
