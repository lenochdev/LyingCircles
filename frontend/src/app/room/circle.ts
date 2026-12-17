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
import { LucideDynamicIcon, LucideIcon, LucideMail, LucideMessagesSquare } from '@lucide/angular';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';
import { Contacts } from './contact/contacts';
import { Leaders } from './leaders';
import { seatDirections, seatSize } from './seating';

/** What a game wants to show at somebody's seat. */
export interface SeatInfo {
  /** Whether the person still takes part. */
  lit: boolean;
  /** Everything that is only visible otherwise, for screen readers. */
  status: string[];
  /** Symbols on the picture. */
  badges?: LucideIcon[];
  label?: string;
  tone?: 'good' | 'evil';
  note?: string;
  /** New messages from this person, apart from those in the chat. */
  unread?: number;
}

/** What is going on with somebody in words, beginning with the state in the game. */
export function describe(person: Person, info: SeatInfo, contacts: Contacts): string[] {
  const [first, ...rest] = info.status;
  const unread = unreadFrom(person, info, contacts);
  return [
    first,
    person.online ? '' : 'nicht verbunden',
    ...rest,
    contacts.isBusy(person.id) ? 'in einem Einzelgespräch' : '',
    unread ? `neue Nachrichten: ${unread}` : '',
  ].filter(Boolean);
}

function unreadFrom(person: Person, info: SeatInfo, contacts: Contacts): number {
  return (info.unread ?? 0) + (contacts.unread().get(person.id) ?? 0);
}

/** The people around the table. The content of the element goes in the middle. */
@Component({
  selector: 'app-circle',
  imports: [Avatar, Leaders, LucideDynamicIcon, LucideMail, LucideMessagesSquare],
  template: `
    <app-leaders class="absolute top-0 left-0 max-md:hidden" [size]="0.75 * size()" />
    <!-- In the middle, or just far enough to the right for what is on the left. -->
    <div
      class="@container ml-[max(min(var(--dock,0px),100cqw-var(--circle)),(100cqw-var(--circle))/2)] aspect-square w-(--circle)"
    >
      <!-- Pictures are as far out as they fit. Small circles need the room in the middle. -->
      <div
        class="relative size-full [--picture:min(var(--seat)*0.6,14cqw)] [--radius:calc(48.5cqw-var(--picture)/2)] @lg:[--picture:calc(var(--seat)*0.75)]"
        [style.--seat]="size() + 'cqw'"
      >
        <div
          class="border-line absolute inset-[calc(50cqw-var(--radius))] rounded-full border"
        ></div>
        <svg viewBox="0 0 100 100" class="text-line absolute inset-0 size-full" aria-hidden="true">
          <circle
            cx="50"
            cy="50"
            r="27"
            fill="none"
            stroke="currentColor"
            stroke-width="0.2"
            stroke-dasharray="0.4 1.6"
          />
        </svg>
        <ul #list aria-label="Kreis">
          @for (seat of seats(); track seat.person?.id ?? $index) {
            <li
              class="absolute top-[calc(50%+var(--y)*var(--radius))] left-[calc(50%+var(--x)*var(--radius))] w-(--seat) -translate-1/2 transition-all duration-700"
              [style.--x]="seat.x"
              [style.--y]="seat.y"
            >
              @if (seat.person; as person) {
                <button
                  type="button"
                  class="flex w-full flex-col items-center rounded-xl text-xs leading-tight @lg:text-sm"
                  [attr.aria-pressed]="selected() === person.id"
                  (click)="toggle(person)"
                >
                  <span class="relative w-(--picture)">
                    <app-avatar
                      class="outline-ink w-full text-base @lg:text-3xl"
                      [class.outline-2]="selected() === person.id"
                      [class.outline-offset-4]="selected() === person.id"
                      [person]="person"
                      [lit]="seat.lit"
                    />
                    @if (seat.badges?.length) {
                      <span
                        class="bg-ink text-night absolute -top-2 -right-2 flex gap-1 rounded-full p-1 text-sm @lg:top-[4%] @lg:right-[4%] @lg:p-1.5 @lg:text-base"
                      >
                        @for (badge of seat.badges; track badge) {
                          <svg [lucideIcon]="badge" size="1em" strokeWidth="3"></svg>
                        }
                      </span>
                    }
                    @if (seat.unread) {
                      <span
                        class="bg-ink text-night absolute bottom-1 -left-2 flex items-center gap-1 rounded-full px-2 py-0.5 font-bold @lg:bottom-[14%] @lg:left-0"
                        aria-hidden="true"
                      >
                        <svg lucideMail size="1.1em" strokeWidth="2.5"></svg>
                        {{ seat.unread }}
                      </span>
                    } @else if (seat.talking) {
                      <span
                        class="bg-night text-ink absolute bottom-1 -left-2 rounded-full p-1.5 @lg:bottom-[14%] @lg:left-0"
                        aria-hidden="true"
                      >
                        <svg lucideMessagesSquare size="1.2em"></svg>
                      </span>
                    }
                  </span>
                  <span
                    [class]="$index === own() ? 'bg-ink text-night' : 'bg-night'"
                    class="relative -mt-1 max-w-full truncate rounded px-1 font-medium @lg:-mt-2.5"
                    >{{ person.name }}</span><span class="sr-only">, {{ seat.status }}</span>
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
                  class="text-muted enabled:hover:text-ink group flex w-full flex-col items-center rounded-xl text-xs leading-tight @lg:text-sm"
                  [disabled]="store.isLeader()"
                  (click)="sit($index)"
                >
                  <span
                    class="border-line group-enabled:group-hover:border-lamp aspect-square w-(--picture) rounded-full border-2 border-dashed"
                  ></span>
                  <span class="bg-night relative -mt-1 rounded px-1 @lg:-mt-2.5">frei</span>
                  @if (!store.isLeader()) {
                    <span class="sr-only">, auf Platz {{ $index + 1 }} setzen</span>
                  }
                </button>
              }
            </li>
          }
        </ul>
        <div class="absolute inset-[24%] flex @lg:inset-[27%] items-center justify-center">
          <ng-content />
        </div>
      </div>
    </div>
  `,
  host: {
    class: '@container relative flex flex-col justify-center lg:h-full',
    '[style.--circle]': 'circle',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Circle {
  protected readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

  readonly info = input.required<(person: Person) => SeatInfo>();
  readonly selected = model<string | null>(null);

  /** As large as possible. An open chat on small screens only makes it smaller down to 34rem. */
  protected readonly circle =
    'min(100cqw, 64rem, 100dvh - 2rem, max(100cqw - var(--dock, 0px), var(--least, 34rem)))';
  protected readonly size = computed(() => seatSize(this.store.seats().length));
  protected readonly own = computed(() =>
    this.store.seats().findIndex((p) => p && p.id === this.store.state()?.you.id),
  );
  protected readonly seats = computed(() => {
    const seats = this.store.seats();
    const bottom = this.store.state()?.sameView ? 0 : this.own();
    const directions = seatDirections(seats.length, bottom);
    return seats.map((person, i) => {
      if (!person) return { ...directions[i], person };
      const info = this.info()(person);
      const unread = unreadFrom(person, info, this.contacts);
      const talking = this.contacts.isBusy(person.id);
      const words = describe(person, info, this.contacts);
      const status = [...words, ...(i === this.own() ? ['du'] : [])].join(', ');
      return { ...directions[i], person, ...info, unread, talking, status };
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
