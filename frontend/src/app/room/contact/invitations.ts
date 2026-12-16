import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';

/** Who wants to talk to you alone. It stays in view wherever you have scrolled. */
@Component({
  selector: 'app-invitations',
  template: `
    <ul aria-live="polite" aria-label="Einladungen" class="space-y-2">
      @for (person of contacts.invitations(); track person.id) {
        <li
          class="bg-ink text-night pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg px-4 py-2 shadow-lg"
        >
          <span class="mr-auto font-medium text-pretty">
            {{ person.name }} möchte allein mit dir sprechen.
          </span>
          <span class="flex gap-2">
            <button
              type="button"
              class="btn bg-night text-ink hover:bg-night/80"
              [attr.aria-label]="'Gespräch mit ' + person.name + ' annehmen'"
              (click)="store.send({ type: 'acceptTalk', target: person.id })"
            >
              Annehmen
            </button>
            <button
              type="button"
              class="btn border-night text-night hover:bg-night/10 border bg-transparent"
              [attr.aria-label]="'Gespräch mit ' + person.name + ' ablehnen'"
              (click)="store.send({ type: 'declineTalk', target: person.id })"
            >
              Ablehnen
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
