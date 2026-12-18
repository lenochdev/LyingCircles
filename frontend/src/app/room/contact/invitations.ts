import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';

/** Who wants to talk to you alone. It stays in view wherever you have scrolled. */
@Component({
  selector: 'app-invitations',
  imports: [TranslatePipe],
  template: `
    <ul
      aria-live="polite"
      [attr.aria-label]="'room.contact.invitations.list' | translate"
      class="space-y-2"
    >
      @for (person of contacts.invitations(); track person.id) {
        <li
          class="bg-ink text-night pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg px-4 py-2 shadow-lg"
        >
          <span class="mr-auto font-medium text-pretty">{{
            'room.contact.invitations.wants' | translate: { name: person.name }
          }}</span>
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
  protected readonly contacts = inject(Contacts);
}
