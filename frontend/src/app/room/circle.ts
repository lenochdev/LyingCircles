import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';
import { seatPositions, seatSize } from './seating';

/** What a game wants to show at somebody's seat. */
export interface SeatInfo {
  /** Whether the person still takes part. */
  lit: boolean;
  /** Everything that is only visible otherwise, for screen readers. */
  status: string[];
  /** A symbol on the picture. */
  badge?: string;
  label?: string;
  tone?: 'good' | 'evil';
  note?: string;
}

/** The people around the table. The content of the element goes in the middle. */
@Component({
  selector: 'app-circle',
  imports: [Avatar],
  template: `
    <div class="relative mx-auto aspect-square w-full max-w-[min(48rem,92dvh)]">
      <svg viewBox="0 0 100 100" class="text-line absolute inset-0 size-full" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="0.2">
          <circle cx="50" cy="50" r="41" />
          <circle cx="50" cy="50" r="30" stroke-dasharray="0.4 1.6" />
        </g>
      </svg>
      <ul aria-label="Kreis">
        @for (seat of seats(); track seat.person.id) {
          <li
            class="absolute -translate-1/2 transition-all duration-700"
            [style.left.%]="seat.left"
            [style.top.%]="seat.top"
            [style.width.%]="size()"
          >
            <button
              type="button"
              class="flex w-full flex-col items-center rounded-xl text-xs leading-tight sm:text-sm"
              [attr.aria-pressed]="selected() === seat.person.id"
              (click)="toggle(seat.person)"
            >
              <span class="relative w-3/5">
                <app-avatar
                  class="outline-ink w-full text-base sm:text-xl"
                  [class.outline-2]="selected() === seat.person.id"
                  [class.outline-offset-4]="selected() === seat.person.id"
                  [person]="seat.person"
                  [lit]="seat.lit"
                />
                @if (seat.badge) {
                  <span
                    class="bg-ink text-night absolute -top-2 -right-2 rounded-full px-2 py-0.5 font-bold"
                    aria-hidden="true"
                    >{{ seat.badge }}</span
                  >
                }
              </span>
              <span class="bg-night mt-1 max-w-full truncate rounded px-1 font-medium">{{
                seat.person.name
              }}</span><span class="sr-only">, {{ seat.status }}</span>
              @if (seat.label) {
                <span
                  class="bg-night max-w-full truncate rounded px-1"
                  [class.text-evil]="seat.tone === 'evil'"
                  [class.text-good]="seat.tone === 'good'"
                  >{{ seat.label }}</span
                >
              }
              @if (seat.note) {
                <span class="bg-night text-lamp max-w-full truncate rounded px-1">{{
                  seat.note
                }}</span>
              }
            </button>
          </li>
        }
      </ul>
      <div class="absolute inset-[24%] flex items-center justify-center">
        <ng-content />
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Circle {
  private readonly store = inject(RoomStore);

  readonly info = input.required<(person: Person) => SeatInfo>();
  readonly selected = model<string | null>(null);

  protected readonly size = computed(() => seatSize(this.store.players().length));
  protected readonly seats = computed(() => {
    const players = this.store.players();
    const own = players.findIndex((p) => p.id === this.store.state()?.you.id);
    const positions = seatPositions(players.length, own);
    return players.map((person, i) => {
      const info = this.info()(person);
      const [first, ...rest] = info.status;
      const status = [first, person.online ? '' : 'nicht verbunden', ...rest];
      return { ...positions[i], person, ...info, status: status.filter(Boolean).join(', ') };
    });
  });

  protected toggle(person: Person): void {
    this.selected.update((id) => (id === person.id ? null : person.id));
  }
}
