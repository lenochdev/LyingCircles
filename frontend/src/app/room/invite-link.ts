import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RoomStore } from '../core/room-store';

/** The link that brings others into the room, ready to copy. */
@Component({
  selector: 'app-invite-link',
  template: `
    <div class="flex gap-2">
      <input class="field" readonly [value]="store.link()" aria-label="Einladungslink" />
      <button type="button" class="btn" (click)="copy()">
        {{ copied() ? 'Kopiert' : 'Kopieren' }}
      </button>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteLink {
  protected readonly store = inject(RoomStore);
  protected readonly copied = signal(false);

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.store.link());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.store.showError('Kopieren hat nicht geklappt. Markiere den Link von Hand.');
    }
  }
}
