import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';

/** The link that brings others into the room, ready to copy. */
@Component({
  selector: 'app-invite-link',
  imports: [TranslatePipe],
  template: `
    <div class="flex gap-2">
      <input
        class="field"
        readonly
        [value]="store.link()"
        [attr.aria-label]="'room.inviteLink.link' | translate"
      />
      <button type="button" class="btn" (click)="copy()">
        {{ (copied() ? 'room.inviteLink.copied' : 'room.inviteLink.copy') | translate }}
      </button>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteLink {
  protected readonly store = inject(RoomStore);
  protected readonly copied = signal(false);
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.store.link());
      this.copied.set(true);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.store.showError({ key: 'room.inviteLink.failed' });
    }
  }
}
