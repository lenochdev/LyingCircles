import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';

/**
 * Those who lead the game, for the corner next to the circle. It relies on the
 * container and on --circle, which circle.ts sets.
 */
@Component({
  selector: 'app-leaders',
  imports: [Avatar, TranslatePipe],
  template: `
    @if (store.leaders().length) {
      <div class="w-fit text-center text-sm leading-tight">
        <ul class="flex gap-2" [attr.aria-label]="'room.leaders.leaders' | translate">
          @for (person of store.leaders(); track person.id) {
            <li class="flex flex-col items-center" [style.width]="width()">
              <app-avatar class="w-full text-3xl" [person]="person" [priority]="true" />
              <span
                class="bg-night relative -mt-2.5 max-w-full truncate rounded px-1 font-medium"
                [class.text-muted]="person.away"
                >{{ person.name }}</span
              >
              @if (!person.online) {
                <span class="sr-only">{{ 'room.leaders.offline' | translate }}</span>
              }
            </li>
          }
        </ul>
        <p class="text-muted" aria-hidden="true">{{ 'room.leaders.leaders' | translate }}</p>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Leaders {
  protected readonly store = inject(RoomStore);

  /** How large the pictures in the circle are, in percent of it. */
  readonly size = input.required<number>();

  /**
   * As large as in the circle, or what fits into the corner without touching it. No
   * larger than what leaves room for the door in the middle of the left side.
   */
  protected readonly width = computed(() => {
    const corner = this.store.leaders().length === 1 ? 15 : 10.5;
    return (
      `min(8.5rem, 14dvh, var(--circle) * ${this.size() / 100}, ` +
      `var(--circle) * ${corner / 100} + (100cqw - var(--circle)) / 6)`
    );
  });
}
