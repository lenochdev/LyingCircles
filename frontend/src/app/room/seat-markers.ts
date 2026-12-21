import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideMinus } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { RoleToken, SeatToken, TokenFace, Tone, mayNote } from './role-token';

/** A reminder by somebody's picture, with the icon of the role it comes from. */
export interface SeatMarker extends TokenFace {
  text: string;
  tone?: Tone;
  /** Whether it is your own note. */
  noted?: boolean;
  /** Whether everybody sees it, as some of those of the leaders. */
  shared?: boolean;
  /** Takes it away, missing if you may not. */
  remove?: () => void;
}

/** A reminder to put, from a role or in your own words. */
export interface MarkerText {
  role?: string;
  text: string;
  /** How the hand of the person counts while it lies there, see SeatMarkers.weighs. */
  votes?: number;
}

/** The reminders a role brings along, and how they look. */
export interface MarkerGroup extends TokenFace {
  name: string;
  tone?: Tone;
  items: MarkerText[];
}

/** The reminders by one person, and how you put more. */
export interface SeatMarkers {
  list: SeatMarker[];
  /** Puts a new one, for everybody to see if shared. Missing if you may not. */
  add?: (marker: MarkerText, shared: boolean) => void;
  /** Whether new ones can be for everybody: those of the leaders. */
  sharable?: boolean;
  /** Whether new ones can change how the hand of the person counts in a vote. */
  weighs?: boolean;
  suggestions?: MarkerGroup[];
}

/**
 * The reminders by a person for you: those the game shows, and during the game
 * those you put yourself, which only you see. With always, as in a game with
 * leaders, also before and after it, see mayNote.
 */
export function marksFor(
  store: RoomStore,
  person: Person,
  shown: SeatMarker[] = [],
  suggestions?: MarkerGroup[],
  look?: (role: string | undefined) => TokenFace & { tone?: Tone },
  always = false,
): SeatMarkers {
  const noting = mayNote(store, always);
  const own = noting ? (store.state()?.you.marks?.[person.id] ?? []) : [];
  const send = (mark: MarkerText, on: boolean) =>
    store.send({ type: 'mark', target: person.id, role: mark.role, text: mark.text, on });
  return {
    list: [
      ...shown,
      ...own.map((mark) => ({
        ...look?.(mark.role),
        text: mark.text,
        noted: true,
        remove: () => send(mark, false),
      })),
    ],
    add: noting ? (mark) => send(mark, true) : undefined,
    suggestions: noting ? suggestions : undefined,
  };
}

/** The size of a reminder, and the distance from one to the next, in pictures. */
const SIZE = 0.36;
const STEP = 0.42;
const MARGIN = 0.05;
/**
 * At most so many reminders show by a picture. With more, the last place shows how
 * many more there are, and opens the row to all of them.
 */
const MAX_SHOWN = 3;

/**
 * How far from the middle of the picture the first reminder sits, in pictures,
 * going in the direction (x, y): clear of the picture, of the name below it and
 * of the role token at the lower right.
 */
export function markerStart(x: number, y: number, token: boolean): number {
  const r = SIZE / 2 + MARGIN;
  for (let d = 0.5 + r; d < 2; d += 0.01) {
    const [px, py] = [x * d, y * d];
    if (token && Math.hypot(px - 0.43, py - 0.25) < 0.23 + r) continue;
    const dx = Math.max(Math.abs(px) - 0.5, 0);
    const dy = Math.max(0.42 - py, py - 0.8, 0);
    if (Math.hypot(dx, dy) < r) continue;
    return d;
  }
  return 2;
}

interface Slot {
  left: string;
  top: string;
  marker?: SeatMarker;
  token?: SeatToken;
  /** Opens the row to the reminders not shown, or closes it again. */
  toggle?: 'more' | 'less';
}

/**
 * The reminders by somebody's picture, in a row towards the middle of the
 * circle, no more than MAX_SHOWN unless opened. Where you can put more, empty
 * places show at the end of the row while you point at the seat, while it has the
 * focus and while it is selected.
 */
@Component({
  selector: 'app-seat-markers',
  imports: [LucideMinus, RoleToken, TranslatePipe],
  template: `
    @for (slot of slots(); track $index) {
      @if (slot.toggle) {
        <button
          type="button"
          class="border-line bg-night/85 text-ink hover:border-lamp focus-visible:border-lamp absolute flex aspect-square w-(--mark) items-center justify-center rounded-full border-2 text-[length:calc(var(--mark)*0.4)] font-bold tabular-nums"
          [style.left]="slot.left"
          [style.top]="slot.top"
          [attr.aria-expanded]="slot.toggle === 'less'"
          [attr.aria-label]="
            (slot.toggle === 'more' ? 'room.seatMarkers.more' : 'room.seatMarkers.fewer')
              | translate: { name: name(), count: hidden() }
          "
          (click)="open.set(slot.toggle === 'more')"
        >
          @if (slot.toggle === 'more') {
            +{{ hidden() }}
          } @else {
            <svg lucideMinus class="size-1/2" aria-hidden="true"></svg>
          }
        </button>
      } @else if (slot.marker && slot.token) {
        @if (editable()) {
          <button
            type="button"
            class="absolute w-(--mark) rounded-full"
            [style.left]="slot.left"
            [style.top]="slot.top"
            [attr.aria-label]="
              'room.seatMarkers.marker' | translate: { name: name(), marker: slot.marker.text }
            "
            [title]="slot.marker.text"
            (click)="opened.emit()"
          >
            <app-role-token
              class="w-full"
              [class.ring-2]="slot.marker.shared"
              [class.ring-lamp]="slot.marker.shared"
              [token]="slot.token"
            />
          </button>
        } @else {
          <app-role-token
            class="absolute w-(--mark)"
            [class.ring-2]="slot.marker.shared"
            [class.ring-lamp]="slot.marker.shared"
            [style.left]="slot.left"
            [style.top]="slot.top"
            [title]="slot.marker.text"
            aria-hidden="true"
            [token]="slot.token"
          />
        }
      } @else {
        <button
          type="button"
          class="border-line bg-night/70 hover:border-lamp focus-visible:border-lamp absolute aspect-square w-(--mark) rounded-full border-2 border-dashed transition-[visibility] group-focus-within/seat:visible group-focus-within/seat:delay-0 group-hover/seat:visible group-hover/seat:delay-0"
          [class.invisible]="!shown()"
          [class.delay-500]="!shown()"
          [style.left]="slot.left"
          [style.top]="slot.top"
          [attr.aria-label]="'room.seatMarkers.put' | translate: { name: name() }"
          (click)="opened.emit()"
        ></button>
      }
    }
  `,
  // SIZE of a picture, but no smaller than a finger needs.
  host: { class: 'contents [--mark:max(1.5rem,var(--picture)*0.36)]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeatMarks {
  readonly markers = input.required<SeatMarkers>();
  readonly name = input.required<string>();
  /** The direction from the middle of the circle to the seat. */
  readonly x = input.required<number>();
  readonly y = input.required<number>();
  /** Whether there is a role token to keep clear of. */
  readonly token = input(false);
  /** Whether the empty places show without pointing at the seat. */
  readonly shown = input(false);
  readonly opened = output<void>();

  /** Whether the row shows all reminders, also more than MAX_SHOWN. */
  protected readonly open = signal(false);
  /** How many reminders the closed row leaves out. */
  protected readonly hidden = computed(() =>
    Math.max(0, this.markers().list.length - (MAX_SHOWN - 1)),
  );
  protected readonly editable = computed(
    () => !!this.markers().add || this.markers().list.some((marker) => marker.remove),
  );
  protected readonly slots = computed((): Slot[] => {
    const { list, add } = this.markers();
    // Towards the middle of the circle.
    const [x, y] = [-this.x(), -this.y()];
    const start = markerStart(x, y, this.token());
    const many = list.length > MAX_SHOWN;
    const shown = many && !this.open() ? list.slice(0, MAX_SHOWN - 1) : list;
    const toggles: Slot['toggle'][] = many ? [this.open() ? 'less' : 'more'] : [];
    const empty = !add ? 0 : many ? 1 : Math.max(2, list.length + 1) - list.length;
    const places = [...shown, ...toggles, ...Array<undefined>(empty).fill(undefined)];
    return places.map((place, i) => {
      const marker = typeof place === 'object' ? place : undefined;
      // Larger reminders than SIZE start further out, and keep their distance.
      const d = `(${start} * var(--picture) + (var(--mark) - ${SIZE} * var(--picture)) / 2 + ${i * (STEP / SIZE)} * var(--mark))`;
      return {
        left: `calc(50% + ${x} * ${d} - var(--mark) / 2)`,
        top: `calc(var(--picture) / 2 + ${y} * ${d} - var(--mark) / 2)`,
        toggle: typeof place === 'string' ? place : undefined,
        marker,
        token: marker && {
          name: marker.text,
          tone: marker.tone,
          icon: marker.icon,
          image: marker.image,
          noted: marker.noted,
        },
      };
    });
  });
}
