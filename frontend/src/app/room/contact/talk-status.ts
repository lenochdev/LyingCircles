import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';

/** The talk you are in or have asked for, and the way out of it. */
@Component({
  selector: 'app-talk-status',
  template: `
    @if (contacts.partner(); as partner) {
      <p class="text-muted text-sm text-pretty empty:hidden">{{ company() }}</p>
      <button type="button" class="btn mt-2" (click)="store.send({ type: 'leaveTalk' })">
        Gespräch beenden
      </button>
    } @else if (contacts.invited(); as invited) {
      <p class="text-pretty">Du möchtest mit {{ invited.name }} allein sprechen.</p>
      <button
        type="button"
        class="btn mt-2"
        (click)="store.send({ type: 'declineTalk', target: invited.id })"
      >
        Einladung zurückziehen
      </button>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkStatus {
  protected readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);

  /** Who else is there, because leaders can come along. */
  protected readonly company = computed(() => {
    const state = this.store.state();
    const partner = this.contacts.partner();
    const here = (state?.people ?? []).filter((p) => p.space === state?.you.space);
    const guests = here.filter((p) => p.id !== partner?.id && p.id !== state?.you.id);
    return [
      here.some((p) => p.id === partner?.id) ? '' : `${partner?.name} ist noch nicht da.`,
      ...guests.map((p) => `${p.name} ist auch hier.`),
    ]
      .filter(Boolean)
      .join(' ');
  });
}
