import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { Seat, SeatView } from './seat';

/**
 * Those who lead the game, for the corner next to the circle, or above it on small
 * screens. They can be selected and noted like everybody in it, see circle.ts, which
 * sets the container and --circle this relies on.
 */
@Component({
  selector: 'app-leaders',
  imports: [Seat, TranslatePipe],
  template: `
    @if (seats().length) {
      <div class="w-fit text-center text-sm leading-tight">
        <ul class="flex gap-2" [attr.aria-label]="'room.leaders.leaders' | translate">
          @for (seat of seats(); track seat.person.id) {
            <li
              class="group/seat relative focus-within:z-20 hover:z-20"
              [class.z-20]="selected() === seat.person.id"
              [style.width]="width()"
              [style.--picture]="width()"
            >
              <app-seat
                [view]="seat"
                [selected]="selected() === seat.person.id"
                (pressed)="pressed.emit(seat)"
                (picked)="picked.emit({ id: seat.person.id, what: $event })"
              />
            </li>
          }
        </ul>
        <!-- On the page color, like the names, so that the lines of talks pass under it. -->
        <p class="text-muted bg-night mx-auto w-fit rounded px-1" aria-hidden="true">
          {{ 'room.leaders.leaders' | translate }}
        </p>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Leaders {
  protected readonly store = inject(RoomStore);

  /** How large the pictures in the circle are, in percent of it. */
  readonly size = input.required<number>();
  readonly seats = input.required<readonly SeatView[]>();
  /** The id of the person selected in the circle or here. */
  readonly selected = input<string | null>(null);
  readonly pressed = output<SeatView>();
  /** The role token or the reminders of somebody are to be changed. */
  readonly picked = output<{ id: string; what: 'token' | 'markers' }>();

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
