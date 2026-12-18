import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';
import { nameList } from './conversations';

/** The talk you are in or have asked for, and the way out of it. */
@Component({
  selector: 'app-talk-status',
  imports: [TranslatePipe],
  template: `
    @if (contacts.talk()) {
      <p class="text-pretty">{{ company() }}</p>
      <p class="text-muted text-sm text-pretty empty:hidden">{{ others() }}</p>
      <button type="button" class="btn mt-2" (click)="store.send({ type: 'leaveTalk' })">
        {{
          (contacts.company().length > 1
            ? 'room.contact.talkStatus.leave'
            : 'room.contact.talkStatus.end'
          ) | translate
        }}
      </button>
    }
    @if (asked().length) {
      <ul class="space-y-2" [class.mt-3]="contacts.talk()">
        @for (person of asked(); track person.id) {
          <li>
            <p class="text-pretty">
              {{ 'room.contact.talkStatus.wants' | translate: { name: person.name } }}
            </p>
            <button
              type="button"
              class="btn mt-2"
              [attr.aria-label]="
                'room.contact.talkStatus.withdrawFrom' | translate: { name: person.name }
              "
              (click)="store.send({ type: 'declineTalk', target: person.id })"
            >
              {{ 'room.contact.talkStatus.withdraw' | translate }}
            </button>
          </li>
        }
      </ul>
    }
  `,
  host: { class: 'block empty:hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkStatus {
  protected readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** Whom you have asked and who has not come yet. Those in a talk already are in company(). */
  protected readonly asked = computed(() => {
    const company = new Set(this.contacts.company().map((p) => p.id));
    return this.contacts.invited().filter((p) => !company.has(p.id));
  });
  protected readonly company = computed(() =>
    this.i18n.t('room.contact.talkStatus.with', {
      names: nameList(
        this.contacts.company().map((p) => p.name),
        this.i18n.lang(),
      ),
    }),
  );
  /** Who has not come yet, and who else is there, because leaders can come along. */
  protected readonly others = computed(() => {
    const state = this.store.state();
    const company = this.contacts.company();
    const here = (state?.people ?? []).filter((p) => p.space === state?.you.space);
    const guests = here.filter(
      (p) => p.id !== state?.you.id && !company.some((other) => other.id === p.id),
    );
    const t = (key: string, name: string) => this.i18n.t(key, { name });
    return [
      ...company
        .filter((p) => p.space !== state?.you.space)
        .map((p) => t('room.contact.talkStatus.notYet', p.name)),
      ...guests.map((p) => t('room.contact.talkStatus.alsoHere', p.name)),
    ].join(' ');
  });
}
