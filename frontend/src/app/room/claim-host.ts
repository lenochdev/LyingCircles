import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideCrown } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';

/**
 * When nobody who runs the room has been here for a few minutes, everybody
 * who may is offered to take it over, so that it does not stand still. Whoever
 * clicks first gets it, see table.HostAway on the server.
 */
@Component({
  selector: 'app-claim-host',
  imports: [LucideCrown, TranslatePipe],
  template: `
    <div aria-live="polite">
      @if (shown()) {
        <div
          class="bg-ink text-night pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg px-4 py-2 shadow-lg"
        >
          <svg lucideCrown size="20" aria-hidden="true"></svg>
          <span class="mr-auto font-medium text-pretty">{{
            (led() ? 'room.claimHost.leaderGone' : 'room.claimHost.hostGone') | translate
          }}</span>
          <button
            type="button"
            class="btn bg-night text-ink hover:bg-night/80"
            (click)="store.send({ type: 'claimHost' })"
          >
            {{ (led() ? 'room.claimHost.lead' : 'room.claimHost.take') | translate }}
          </button>
        </div>
      }
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClaimHost {
  protected readonly store = inject(RoomStore);

  protected readonly shown = computed(() => !!this.store.state()?.you.mayLead);
  protected readonly led = computed(() => !!this.store.kind()?.led);
}
