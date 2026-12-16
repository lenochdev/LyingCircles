import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';
import { Center } from './center';
import { seatPositions, seatSize } from './seating';

@Component({
  selector: 'app-circle',
  imports: [Avatar, Center],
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
                  [lit]="seat.person.alive"
                />
                @if (seat.raised) {
                  <span
                    class="bg-ink text-night absolute -top-2 -right-2 rounded-full px-2 py-0.5 font-bold"
                    aria-hidden="true"
                    >✋</span
                  >
                }
              </span>
              <span class="bg-night mt-1 max-w-full truncate rounded px-1 font-medium">{{
                seat.person.name
              }}</span><span class="sr-only">, {{ seat.status }}</span>
              @if (seat.role; as role) {
                <span
                  class="bg-night max-w-full truncate rounded px-1"
                  [class.text-evil]="seat.evil"
                  [class.text-good]="!seat.evil"
                  >{{ role }}</span
                >
              }
              @if (seat.person.markers?.length) {
                <span class="bg-night text-lamp max-w-full truncate rounded px-1">{{
                  seat.person.markers?.join(', ')
                }}</span>
              }
            </button>
          </li>
        }
      </ul>
      <div class="absolute inset-[24%] flex items-center justify-center">
        <app-center [selected]="selected()" />
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Circle {
  private readonly store = inject(RoomStore);

  readonly selected = model<string | null>(null);

  protected readonly size = computed(() => seatSize(this.store.players().length));
  protected readonly seats = computed(() => {
    const players = this.store.players();
    const own = players.findIndex((p) => p.id === this.store.state()?.you.id);
    const positions = seatPositions(players.length, own);
    const hands = new Set(this.store.vote()?.hands);
    return players.map((person, i) => {
      const role = this.store.role(person.role);
      const raised = hands.has(person.id);
      const status = [
        person.alive ? 'leuchtet' : 'erloschen',
        person.online ? '' : 'nicht verbunden',
        raised ? 'Hand gehoben' : '',
      ];
      return {
        ...positions[i],
        person,
        raised,
        role: role?.name,
        evil: role !== undefined && this.store.isEvil(role),
        status: status.filter(Boolean).join(', '),
      };
    });
  });

  protected toggle(person: Person): void {
    this.selected.update((id) => (id === person.id ? null : person.id));
  }
}
