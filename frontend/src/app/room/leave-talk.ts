import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideLogOut } from '@lucide/angular';
import { I18n } from '../core/i18n';
import { TranslatePipe } from '@ngx-translate/core';
import { Contacts } from './contact/contacts';

/**
 * The way out of your talk, at your own picture while you are in one. Game masters
 * who have come along go back to the first room.
 */
@Component({
  selector: 'app-leave-talk',
  imports: [LucideLogOut, TranslatePipe],
  template: `
    @if (contacts.room()) {
      <button
        type="button"
        class="bg-night text-lamp border-lamp hover:bg-lamp hover:text-night flex aspect-square w-(--act) items-center justify-center rounded-full border-2 shadow-lg transition-colors"
        [attr.aria-label]="label()"
        aria-keyshortcuts="Backspace"
        [title]="
          'room.keys.with' | translate: { action: label(), key: 'room.keys.backspace' | translate }
        "
        (click)="contacts.leaveRoom()"
      >
        <svg lucideLogOut size="1em"></svg>
      </button>
    }
  `,
  // As large as the buttons by the pictures of others, see seat-actions.ts.
  host: {
    class: 'block [--act:max(1.5rem,var(--picture)*0.3)] text-[length:calc(var(--act)*0.5)]',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaveTalk {
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** Leaving a talk of two ends it. */
  protected readonly label = computed(() => {
    const [other, ...more] = this.contacts.company();
    return this.contacts.talk() && other && !more.length
      ? this.i18n.t('room.contact.talkButton.end', { name: other.name })
      : this.i18n.t('room.contact.talkButton.leave');
  });
}
