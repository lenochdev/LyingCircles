import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';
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
      <ul #list aria-label="Kreis">
        @for (seat of seats(); track seat.person?.id ?? $index) {
          <li
            class="absolute -translate-1/2 transition-all duration-700"
            [style.left.%]="seat.left"
            [style.top.%]="seat.top"
            [style.width.%]="size()"
          >
            @if (seat.person; as person) {
              <button
                type="button"
                class="flex w-full flex-col items-center rounded-xl text-xs leading-tight sm:text-sm"
                [attr.aria-pressed]="selected() === person.id"
                (click)="toggle(person)"
              >
                <span class="relative w-3/5">
                  <app-avatar
                    class="outline-ink w-full text-base sm:text-xl"
                    [class.outline-2]="selected() === person.id"
                    [class.outline-offset-4]="selected() === person.id"
                    [person]="person"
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
                  person.name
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
            } @else {
              <button
                type="button"
                class="text-muted enabled:hover:text-ink group flex w-full flex-col items-center rounded-xl text-xs leading-tight sm:text-sm"
                [disabled]="store.isLeader()"
                (click)="sit($index)"
              >
                <span
                  class="border-line group-enabled:group-hover:border-lamp aspect-square w-3/5 rounded-full border-2 border-dashed"
                ></span>
                <span class="bg-night mt-1 rounded px-1">frei</span>
                @if (!store.isLeader()) {
                  <span class="sr-only">, auf Platz {{ $index + 1 }} setzen</span>
                }
              </button>
            }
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
  protected readonly store = inject(RoomStore);
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

  readonly info = input.required<(person: Person) => SeatInfo>();
  readonly selected = model<string | null>(null);

  protected readonly size = computed(() => seatSize(this.store.seats().length));
  private readonly own = computed(() =>
    this.store.seats().findIndex((p) => p && p.id === this.store.state()?.you.id),
  );
  protected readonly seats = computed(() => {
    const seats = this.store.seats();
    const positions = seatPositions(seats.length, this.own());
    return seats.map((person, i) => {
      if (!person) return { ...positions[i], person };
      const info = this.info()(person);
      const [first, ...rest] = info.status;
      const status = [first, person.online ? '' : 'nicht verbunden', ...rest];
      return { ...positions[i], person, ...info, status: status.filter(Boolean).join(', ') };
    });
  });
  /** The empty seat you are about to take. */
  private wanted?: number;

  constructor() {
    // The button of an empty seat is gone once you sit there, so keep the focus.
    afterRenderEffect(() => {
      if (this.own() !== this.wanted) return;
      this.wanted = undefined;
      this.list().nativeElement.children[this.own()]?.querySelector('button')?.focus();
    });
  }

  protected toggle(person: Person): void {
    this.selected.update((id) => (id === person.id ? null : person.id));
  }

  protected sit(seat: number): void {
    const you = this.store.state()?.you.id;
    if (!you) return;
    this.wanted = seat;
    this.store.send({ type: 'sit', target: you, seat });
  }
}
