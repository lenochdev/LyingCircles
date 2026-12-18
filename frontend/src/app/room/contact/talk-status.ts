import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';

/** The talk you are in or have asked for, and the way out of it. */
@Component({
  selector: 'app-talk-status',
  imports: [TranslatePipe],
  template: `
    @if (contacts.partner(); as partner) {
      <p class="text-muted text-sm text-pretty empty:hidden">{{ company() }}</p>
      <button type="button" class="btn mt-2" (click)="store.send({ type: 'leaveTalk' })">
        {{ 'room.contact.talkStatus.end' | translate }}
      </button>
    } @else if (contacts.invited(); as invited) {
      <p class="text-pretty">
        {{ 'room.contact.talkStatus.wants' | translate: { name: invited.name } }}
      </p>
      <button
        type="button"
        class="btn mt-2"
        (click)="store.send({ type: 'declineTalk', target: invited.id })"
      >
        {{ 'room.contact.talkStatus.withdraw' | translate }}
      </button>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkStatus {
  protected readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** Who else is there, because leaders can come along. */
  protected readonly company = computed(() => {
    const state = this.store.state();
    const partner = this.contacts.partner();
    const here = (state?.people ?? []).filter((p) => p.space === state?.you.space);
    const guests = here.filter((p) => p.id !== partner?.id && p.id !== state?.you.id);
    const t = (key: string, name: string) => this.i18n.t(key, { name });
    return [
      here.some((p) => p.id === partner?.id)
        ? ''
        : t('room.contact.talkStatus.notYet', partner?.name ?? ''),
      ...guests.map((p) => t('room.contact.talkStatus.alsoHere', p.name)),
    ]
      .filter(Boolean)
      .join(' ');
  });
}
