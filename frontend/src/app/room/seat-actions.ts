import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { LucideEllipsis, LucideHand, LucideMail, LucideMessagesSquare } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Contacts } from './contact/contacts';

/** What the talk button does, and how it looks while it waits for an answer. */
interface TalkAction {
  label: string;
  /** Set while you talk or wait: then the button takes it back. */
  on?: boolean;
  /** Set if the other one waits for your answer. */
  calls?: boolean;
  run?: () => void;
}

/**
 * The buttons by the picture of the person you have selected in the circle:
 * for hosts to lower their raised hand, to talk alone with them, or to ask
 * them into your talk, to write to them and, if the game has one, to open its
 * menu about them.
 */
@Component({
  selector: 'app-seat-actions',
  imports: [LucideEllipsis, LucideHand, LucideMail, LucideMessagesSquare, TranslatePipe],
  template: `
    @if (lowersHand()) {
      <button
        type="button"
        class="bg-lamp text-night border-lamp flex aspect-square w-(--act) items-center justify-center rounded-full border-2 shadow-lg transition-colors hover:brightness-110"
        [attr.aria-label]="'room.seatActions.lowerHand' | translate: { name: person().name }"
        [title]="'room.seatActions.lowerHand' | translate: { name: person().name }"
        (click)="store.send({ type: 'lowerHand', target: person().id })"
      >
        <svg lucideHand size="1em"></svg>
      </button>
    }
    @if (talk(); as talk) {
      <button
        type="button"
        class="flex aspect-square w-(--act) items-center justify-center rounded-full border-2 shadow-lg transition-colors disabled:opacity-60"
        [class]="
          talk.on
            ? 'bg-lamp text-night border-lamp'
            : talk.calls
              ? 'bg-night text-lamp border-lamp motion-safe:animate-pulse'
              : 'bg-night text-ink border-line enabled:hover:border-lamp'
        "
        [disabled]="!talk.run"
        [attr.aria-label]="talk.label"
        [title]="talk.label"
        (click)="talk.run?.()"
      >
        <svg lucideMessagesSquare size="1em"></svg>
      </button>
    }
    @if (writable()) {
      <button
        type="button"
        class="bg-night text-ink border-line hover:border-lamp relative flex aspect-square w-(--act) items-center justify-center rounded-full border-2 shadow-lg transition-colors"
        [attr.aria-label]="'room.seatActions.write' | translate: { name: person().name }"
        [title]="'room.seatActions.write' | translate: { name: person().name }"
        (click)="contacts.dock()?.open(person().id)"
      >
        <svg lucideMail size="1em"></svg>
        @if (unread()) {
          <span
            class="bg-lamp text-night absolute -top-1.5 -right-1.5 min-w-4 rounded-full px-1 text-[0.625rem] leading-4 font-bold"
            aria-hidden="true"
            >{{ unread() }}</span
          >
        }
      </button>
    }
    @if (menu(); as menu) {
      <button
        type="button"
        class="flex aspect-square w-(--act) items-center justify-center rounded-full border-2 shadow-lg transition-colors"
        [class]="
          menu.open
            ? 'bg-lamp text-night border-lamp'
            : 'bg-night text-ink border-line hover:border-lamp'
        "
        [attr.aria-label]="menu.label"
        [attr.aria-expanded]="menu.open"
        [title]="menu.label"
        (click)="menuToggled.emit()"
      >
        <svg lucideEllipsis size="1em"></svg>
      </button>
    }
  `,
  // A third of a picture, but no smaller than a finger needs.
  host: {
    class:
      'flex gap-[calc(var(--picture)*0.04)] [--act:max(1.5rem,var(--picture)*0.3)] text-[length:calc(var(--act)*0.5)]',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeatActions {
  protected readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  readonly person = input.required<Person>();
  /** Whether you can lower the hand of the person, see Seat. */
  readonly lowersHand = input(false);
  /** Whether the person can be written to or invited to a talk. */
  readonly reachable = input(true);
  /** New messages from the person. */
  readonly unread = input(0);
  /** The menu of the game about the person, if it has one. */
  readonly menu = input<{ label: string; open: boolean }>();
  readonly menuToggled = output<void>();

  protected readonly writable = computed(
    () => this.reachable() && !!this.contacts.dock()?.reaches(this.person()),
  );
  protected readonly talk = computed((): TalkAction | null => {
    if (!this.reachable()) return null;
    const person = this.person();
    const t = (key: string) => this.i18n.t(`room.contact.talkButton.${key}`, { name: person.name });
    const send = (type: 'inviteTalk' | 'acceptTalk' | 'declineTalk') => () =>
      this.store.send({ type, target: person.id });
    switch (this.contacts.relation(person.id)) {
      case 'talking':
        return {
          label: t(this.contacts.company().length > 1 ? 'leave' : 'end'),
          on: true,
          run: () => this.store.send({ type: 'leaveTalk' }),
        };
      case 'invites you':
        return { label: t('accept'), calls: true, run: send('acceptTalk') };
      case 'invited':
        return { label: t('withdraw'), on: true, run: send('declineTalk') };
    }
    if (this.contacts.mayTalkWith(person)) {
      // They can bring you into their talk.
      if (this.contacts.isBusy(person.id)) return { label: t('askBusy'), run: send('inviteTalk') };
      return { label: t(this.contacts.talk() ? 'bring' : 'invite'), run: send('inviteTalk') };
    }
    // Talks there are, only not now.
    const room = this.contacts.comm()?.privateTalk ?? 'off';
    const seated = !person.free && !this.store.inGallery() && !this.store.isLeader();
    return room !== 'off' && seated ? { label: t('notNow') } : null;
  });
}
