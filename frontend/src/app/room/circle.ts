import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  signal,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { LucideIcon, LucideMail } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { Person, Whisper } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Contacts } from './contact/contacts';
import { Flight, Fly, flight, whisperKey } from './flight';
import { Leaders } from './leaders';
import { MarkerPicker, MarkerTarget } from './marker-picker';
import { SeatToken, TokenChoice, opens } from './role-token';
import { Seat, SeatView } from './seat';
import { SeatMarkers } from './seat-markers';
import { seatDirections, seatSize } from './seating';
import { TokenPicker, TokenTarget } from './token-picker';

/** What a game wants to show at somebody's seat. */
export interface SeatInfo {
  /** Whether the person still takes part. */
  lit: boolean;
  /** Everything that is only visible otherwise, for screen readers. */
  status: string[];
  /** Symbols on the picture, some with a tip that says what they mean. */
  badges?: (LucideIcon | Badge)[];
  /**
   * A skull at the top of the picture, as on whoever goes at the end of the day, with
   * what it means. The status says so as well.
   */
  doomed?: string;
  /** The skull of whoever is out, in its place, see SeatSkull. */
  skull?: SeatSkull;
  /**
   * While selected, for the leaders, the skulls that let somebody die, in place of
   * the one of the picture: now, or killed and shown later.
   */
  skulls?: SeatSkull[];
  /** The token beside the picture, in games with roles. */
  token?: SeatToken;
  /** The reminders by the picture, in games with roles. */
  markers?: SeatMarkers;
  note?: string;
  /**
   * Whether the token is still to be turned over, as while the roles are uncovered
   * after the end. It looks so; the status says it.
   */
  covered?: boolean;
  /** Goes up when the person is banished, so that the seat shows it for a moment. */
  banished?: number;
  /** New messages from this person, apart from those in the chat. */
  unread?: number;
  /** A menu of the game about the person, by a button at the picture while selected. */
  menu?: { label: string; open: boolean };
  /**
   * What the hand at your own picture does if not ask for the word: in a vote
   * by hands it votes, and null takes it away.
   */
  hand?: HandAction | null;
  /**
   * In a vote by hands, whether the hand that counts is up. Meanwhile the
   * circle does not show the hands that ask for the word. A hand that was up
   * when the vote began goes on as a vote, if the person may vote.
   */
  voteHand?: boolean;
  /** In a vote by hands around the circle, whether this seat is counted next. */
  voteTurn?: boolean;
  /** Where a hand was counted: how far the count had come with it. */
  voteCount?: number;
}

/**
 * A skull at the top of the picture. On whoever is out it stays, and fades once
 * they have no vote left. Who was killed and is not shown yet has a dashed one,
 * which only the leaders see. With run it is a button for the leaders.
 */
export interface SeatSkull {
  kind: 'dead' | 'killed';
  /** Out without a vote left. */
  spent?: boolean;
  /** What it means or does, as its tip and for screen readers. */
  label: string;
  /** Whether what it stands for is the case, for a button that switches it. */
  pressed?: boolean;
  /** A button for what is not the case yet, such as to let somebody die: it looks lighter. */
  offer?: boolean;
  run?: () => void;
}

/** A symbol on the picture with what it means, as a tip; the status says it too. */
export interface Badge {
  icon: LucideIcon;
  tip: string;
}

/** An arrow from one person to another, such as from who nominates to whom. */
export interface Arrow {
  from: string;
  to: string;
}

/**
 * The hand of a clock that goes around the circle from seat to seat, as while hands
 * are counted. Like the second hand of a clock, it jumps on to each seat.
 */
export interface Sweep {
  /** The seats in the order it passes them. It starts at the seat before the first. */
  order: string[];
  /** Where in the order it is or is on its way to, -1 at the start. */
  at: number;
  /** How long it takes to get there, in milliseconds. */
  ms: number;
}

/** The hand at your own picture. */
export interface HandAction {
  up: boolean;
  label: string;
  toggle: () => void;
}

/** What is going on with somebody in words, beginning with the state in the game. */
export function describe(person: Person, info: SeatInfo, contacts: Contacts, i18n: I18n): string[] {
  const [first, ...rest] = info.status;
  const unread = unreadFrom(person, info, contacts);
  return [
    first,
    tokenWords(info.token, i18n),
    info.markers?.list.length
      ? i18n.t('room.circle.markers', {
          list: info.markers.list.map((marker) => marker.text).join(', '),
        })
      : '',
    person.free
      ? i18n.t('room.circle.freeSeat')
      : person.online
        ? ''
        : i18n.t('room.circle.offline'),
    person.hand && info.voteHand === undefined
      ? i18n.t('room.circle.hand', { place: person.hand })
      : '',
    ...rest,
    contacts.isBusy(person.id)
      ? i18n.t('room.circle.talking')
      : person.away
        ? i18n.t('room.circle.away')
        : '',
    unread ? i18n.t('room.circle.unread', { count: unread }) : '',
  ].filter(Boolean);
}

function tokenWords(token: SeatToken | undefined, i18n: I18n): string {
  if (!token?.name) return '';
  return token.noted ? i18n.t('room.token.noted', { role: token.name }) : token.name;
}

function unreadFrom(person: Person, info: SeatInfo, contacts: Contacts): number {
  return (info.unread ?? 0) + (contacts.unread().get(person.id) ?? 0);
}

/** A line between two who talk alone, see Circle.draw(). */
interface TalkLine {
  key: string;
  /** The path, in pixels from the top left of the circle's element. */
  d: string;
  /** Whether you are in the talk. */
  own: boolean;
}

interface Point {
  x: number;
  y: number;
}

/** Where a picture is, and how far its edge is from there. */
interface Spot extends Point {
  id: string;
  r: number;
}

/** Room between a picture and the line, in pixels. */
const GAP = 6;

/**
 * A gentle curve from the edge of one picture to the edge of the other. It bends away
 * from the middle of the circle and keeps out of the inner ring, where the game writes.
 * Empty if the pictures almost touch.
 */
function curve(a: Spot, b: Spot, middle: Point, inner: number, gap = GAP): string {
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord < a.r + b.r + 4 * gap) return '';
  const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let out = { x: half.x - middle.x, y: half.y - middle.y };
  const away = Math.hypot(out.x, out.y);
  // Right across the middle, it goes round below.
  if (away < 1) out = b.x > a.x ? { x: a.y - b.y, y: b.x - a.x } : { x: b.y - a.y, y: a.x - b.x };
  const length = Math.hypot(out.x, out.y);
  // The middle of the curve, which lies halfway between that of the chord and the control point.
  const reach = Math.max(away + 0.12 * chord, 1.06 * inner);
  const top = { x: middle.x + (out.x * reach) / length, y: middle.y + (out.y * reach) / length };
  const control = { x: 2 * top.x - half.x, y: 2 * top.y - half.y };
  const from = toward(a, control, a.r + gap);
  const to = toward(b, control, b.r + gap);
  return `M${point(from)} Q${point(control)} ${point(to)}`;
}

/**
 * A curve from the edge of one picture to the edge of the other that always runs
 * through the middle of the circle, as the arrow from who nominates to whom. Right
 * across the circle it is straight; between neighbours it dips down to the middle.
 */
function throughMiddle(a: Spot, b: Spot, middle: Point, gap = GAP): string {
  if (a.id === b.id) return '';
  // A quadratic curve is halfway between the middle of its ends and its control
  // point at its own middle. The ends move to the edges of the pictures, so the
  // control point is worked out again from where they are then.
  const control = (p: Point, q: Point) => ({
    x: 2 * middle.x - (p.x + q.x) / 2,
    y: 2 * middle.y - (p.y + q.y) / 2,
  });
  let c = control(a, b);
  const from = toward(a, c, a.r + gap);
  const to = toward(b, c, b.r + gap);
  c = control(from, to);
  return `M${point(from)} Q${point(c)} ${point(to)}`;
}

function toward(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) * distance) / length,
    y: from.y + ((to.y - from.y) * distance) / length,
  };
}

function point({ x, y }: Point): string {
  return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
}

/** The people around the table. The content of the element goes in the middle. */
@Component({
  selector: 'app-circle',
  imports: [Fly, Leaders, LucideMail, MarkerPicker, Seat, TokenPicker, TranslatePipe],
  template: `
    <!-- Who talks with whom, below the pictures, also those of the leaders. -->
    <svg class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <defs>
        <marker
          id="arrow-tip"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="4"
          markerHeight="4"
          orient="auto"
        >
          <path class="arrow-tip" d="M0 0 L10 5 L0 10 Z" />
        </marker>
      </defs>
      @for (line of lines(); track line.key) {
        <g class="talk-line" [class.talk-line-own]="line.own">
          <path class="talk-line-glow" [attr.d]="line.d" />
          <path class="talk-line-core" [attr.d]="line.d" />
        </g>
      }
      @if (arrowPath(); as d) {
        <g class="arrow-line">
          <path class="arrow-line-glow" [attr.d]="d" />
          <path class="arrow-line-core" [attr.d]="d" marker-end="url(#arrow-tip)" />
        </g>
      }
    </svg>
    <!-- In the corner, or on small screens, where it would touch the circle, above it. -->
    <app-leaders
      class="max-md:mb-2 md:absolute md:top-0 md:left-0"
      [size]="0.75 * size()"
      [seats]="leaderSeats()"
      [selected]="selected()"
      (pressed)="press($event)"
      (picked)="picking.set($event)"
    />
    <!-- In the middle, unless --shift moves it aside, see board.ts. -->
    <div #ring class="@container mx-auto aspect-square w-(--circle) translate-x-(--shift)">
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
        <!-- The hand of the clock, on the dotted ring and pointing at a seat, with what it has passed. -->
        @if (hand(); as hand) {
          <svg viewBox="0 0 100 100" class="absolute inset-0 size-full" aria-hidden="true">
            <circle
              class="sweep-arc"
              cx="50"
              cy="50"
              r="27"
              pathLength="360"
              [style.rotate]="hand.base + 'deg'"
              [style.stroke-dashoffset]="360 - hand.turn"
              [style.transition-duration]="hand.ms + 'ms'"
            />
            <g
              class="sweep-hand"
              [style.rotate]="hand.base + hand.turn + 'deg'"
              [style.transition-duration]="hand.ms + 'ms'"
            >
              <line x1="77" y1="50" x2="82.5" y2="50" />
              <path d="M85 50 L82 48.3 L82 51.7 Z" />
              <circle cx="77" cy="50" r="1.2" />
            </g>
          </svg>
        }
        <ul #list [attr.aria-label]="'room.circle.circle' | translate">
          @for (seat of seats(); track seat.view?.person?.id ?? $index) {
            <li
              class="group/seat absolute top-[calc(50%+var(--y)*var(--radius))] left-[calc(50%+var(--x)*var(--radius))] z-10 w-(--seat) -translate-1/2 transition-all duration-700 focus-within:z-20 hover:z-20"
              [class.z-20]="selected() === seat.view?.person?.id"
              [class.scale-85]="seat.view?.person?.away"
              [style.--x]="seat.x"
              [style.--y]="seat.y"
            >
              @if (seat.view; as view) {
                <app-seat
                  [view]="view"
                  [selected]="selected() === view.person.id"
                  (pressed)="press(view)"
                  (picked)="picking.set({ id: view.person.id, what: $event })"
                  (menuToggled)="menuToggled.emit(view.person.id)"
                />
              } @else {
                <button
                  type="button"
                  class="text-muted enabled:hover:text-ink group flex w-full flex-col items-center rounded-xl text-xs leading-tight @lg:text-sm"
                  [disabled]="!canSit()"
                  (click)="sit($index)"
                >
                  <span
                    class="border-line group-enabled:group-hover:border-lamp aspect-square w-(--picture) rounded-full border-2 border-dashed"
                  ></span>
                  <span class="bg-night relative -mt-1 rounded px-1 @lg:-mt-2.5">{{
                    'room.circle.free' | translate
                  }}</span>
                  @if (canSit()) {
                    <span class="sr-only">{{
                      'room.circle.sit' | translate: { seat: $index + 1 }
                    }}</span>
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
    <!-- Above the pictures: whoever writes to somebody next to them, as everybody sees it. -->
    @for (flight of flights(); track flight.key) {
      <span
        class="text-lamp pointer-events-none absolute top-0 left-0 z-30 opacity-0 drop-shadow-[0_0_6px_var(--color-night)]"
        [style.font-size.px]="flight.size"
        [appFlight]="flight"
        (landed)="land(flight.key)"
        aria-hidden="true"
      >
        <svg lucideMail size="1em" strokeWidth="2.25" class="block"></svg>
      </span>
    }
    <app-token-picker [target]="tokenTarget()" [choices]="choices()" (closed)="picking.set(null)" />
    <app-marker-picker [target]="markerTarget()" (closed)="picking.set(null)" />
  `,
  host: {
    class: '@container relative flex flex-col justify-center xl:h-full',
    '[style.--circle]': 'circle',
    // Pictures grow and shrink as people come and go.
    '(transitionend)': 'redraw()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Circle {
  protected readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly ring = viewChild.required<ElementRef<HTMLElement>>('ring');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly i18n = inject(I18n);

  readonly info = input.required<(person: Person) => SeatInfo>();
  /** What to show at those who lead, if anything. */
  readonly leaderInfo = input<(person: Person) => SeatInfo>();
  /** The roles that tokens can be set to. */
  readonly choices = input<readonly TokenChoice[]>([]);
  /** An arrow from one picture to another, such as from who nominates to whom. */
  readonly arrow = input<Arrow>();
  /** A clock hand that goes around the circle, such as while hands are counted. */
  readonly sweep = input<Sweep>();
  readonly selected = model<string | null>(null);
  /** The menu of the game about somebody is to be opened or closed. */
  readonly menuToggled = output<string>();

  /** As large as possible, but as far from the left as --beside from the right, see board.ts. */
  protected readonly circle = 'min(100cqw - 2 * var(--beside, 0px), 64rem, 100dvh - 2rem)';
  protected readonly size = computed(() => seatSize(this.store.seats().length));
  /** Empty seats only exist in the lobby, where everybody but the leaders can take one. */
  protected readonly canSit = computed(() => !this.store.isLeader());
  /**
   * Free seats are for those in the gallery who do not know everything, and in the
   * lobby for everybody but the leaders, as empty seats are.
   */
  private readonly canTakeOver = computed(() => {
    switch (this.store.state()?.stage) {
      case 'lobby':
        return this.canSit();
      case 'running':
        return this.store.inGallery() && !this.store.seesAll() && !this.store.state()?.you.sawAll;
      default:
        return false;
    }
  });
  protected readonly own = computed(() =>
    this.store.seats().findIndex((p) => p && p.id === this.store.state()?.you.id),
  );
  protected readonly seats = computed(() => {
    const seats = this.store.seats();
    // The same view for everybody starts with the first seat at the top.
    const bottom = this.store.state()?.sameView ? -1 : this.own();
    const directions = seatDirections(seats.length, bottom);
    return seats.map((person, i) => ({
      ...directions[i],
      view: person && this.view(person, directions[i], this.info()(person)),
    }));
  });
  /** Those who lead, in the corner. As if the circle were below, their reminders go down. */
  protected readonly leaderSeats = computed(() =>
    this.store
      .leaders()
      .map((person) =>
        this.view(
          person,
          { x: 0, y: -1 },
          this.leaderInfo()?.(person) ?? { lit: true, status: [] },
        ),
      ),
  );
  /** Whose token or reminders are open in a dialog. */
  protected readonly picking = signal<{ id: string; what: 'token' | 'markers' } | null>(null);
  protected readonly tokenTarget = computed((): TokenTarget | null => {
    const seat = this.picked('token');
    return seat?.token && opens(seat.token)
      ? { name: seat.person.name, own: seat.own, token: seat.token }
      : null;
  });
  protected readonly markerTarget = computed((): MarkerTarget | null => {
    const seat = this.picked('markers');
    return seat?.markers ? { name: seat.person.name, own: seat.own, markers: seat.markers } : null;
  });
  /** The empty seat you are about to take. */
  private wanted?: number;

  /** Who is together in each talk you may know of, if they are at least two. */
  private readonly talks = computed(() => {
    const state = this.store.state();
    if (!state) return [];
    return (state.talks ?? []).flatMap((talk) => {
      const ids = state.people.filter((p) => p.space === talk.space).map((p) => p.id);
      return ids.length > 1
        ? [{ space: talk.space, ids, own: talk.space === state.you.space }]
        : [];
    });
  });
  protected readonly lines = signal<TalkLine[]>([]);
  protected readonly arrowPath = signal('');
  /** The lines as last drawn, to draw them again only if they have changed. */
  private drawn = '';

  /**
   * Where the clock hand starts and how far around it is, in degrees clockwise
   * from there; the seats are evenly spread, see seatDirections().
   */
  protected readonly hand = computed(() => {
    const sweep = this.sweep();
    const seats = this.seats();
    if (!sweep || !seats.length) return undefined;
    const angle = (id: string | undefined) => {
      const seat = seats.find((s) => s.view?.person.id === id);
      return seat && (Math.atan2(seat.y, seat.x) * 180) / Math.PI;
    };
    const first = angle(sweep.order[0]);
    if (first === undefined) return undefined;
    const base = first - 360 / seats.length;
    const at = sweep.at < 0 ? undefined : angle(sweep.order[sweep.at]);
    const turn = at === undefined ? 0 : (((at - base) % 360) + 360) % 360 || 360;
    return { base, turn, ms: Math.max(0, sweep.ms) };
  });
  private frame = 0;
  /** The letters on their way between neighbours, see Whisper. */
  protected readonly flights = signal<Flight[]>([]);
  /** The whispers that have flown, or were there already as the page loaded. */
  private flown: Set<string> | undefined;

  constructor() {
    effect(() => {
      const whispers = this.store.state()?.whispers;
      if (this.store.state()) untracked(() => this.fly(whispers ?? []));
    });
    // The button of an empty seat is gone once you sit there, so keep the focus.
    afterRenderEffect(() => {
      if (this.own() !== this.wanted) return;
      this.wanted = undefined;
      this.list().nativeElement.children[this.own()]?.querySelector('button')?.focus();
    });
    // Whenever the pictures may have moved.
    afterRenderEffect(() => {
      this.seats();
      this.leaderSeats();
      this.draw();
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.redraw());
      observer.observe(this.element.nativeElement);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        cancelAnimationFrame(this.frame);
      });
    });
  }

  /** Draws the lines again once the pictures have settled. */
  protected redraw(): void {
    if (this.frame || (!this.talks().length && !this.arrow())) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /**
   * Draws a line between those who talk alone, from where their pictures are now; three
   * or more in the circle get a ring of their own, in their order around it. Leaders in
   * the corner join the nearest of them. Those not shown are left out. The arrow of the
   * game is drawn the same way.
   */
  private draw(): void {
    const host = this.element.nativeElement;
    const origin = host.getBoundingClientRect();
    const ring = this.ring().nativeElement.getBoundingClientRect();
    const middle = {
      x: ring.left + ring.width / 2 - origin.left,
      y: ring.top + ring.height / 2 - origin.top,
    };
    // The dotted ring around what the game writes in the middle.
    const inner = 0.27 * ring.width;
    const spot = (id: string): Spot[] => {
      const box = host.querySelector(`[data-picture="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      if (!box?.width) return [];
      const x = box.left + box.width / 2 - origin.left;
      const y = box.top + box.height / 2 - origin.top;
      return [{ id, x, y, r: box.width / 2 }];
    };
    const angle = (s: Spot) => Math.atan2(s.y - middle.y, s.x - middle.x);
    const distance = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.y - a.y);
    const leaders = new Set(this.store.leaders().map((person) => person.id));
    const lines = this.talks().flatMap((talk) => {
      const spots = talk.ids.flatMap(spot);
      const seated = spots.filter((s) => !leaders.has(s.id)).sort((a, b) => angle(a) - angle(b));
      const corner = spots.filter((s) => leaders.has(s.id));
      const ring =
        seated.length > 2 ? seated.map((s, i) => [s, seated[(i + 1) % seated.length]]) : [seated];
      // From the corner only to the nearest in the circle, or else to each other.
      const nearest = (s: Spot) =>
        seated.reduce<Spot | undefined>(
          (best, o) => (!best || distance(s, o) < distance(s, best) ? o : best),
          undefined,
        );
      const pairs = [...ring, ...corner.map((s, i) => [s, nearest(s) ?? corner[i + 1]])];
      return pairs.flatMap(([a, b]) => {
        const d = a && b ? curve(a, b, middle, inner) : '';
        return d ? [{ key: `${talk.space} ${a.id} ${b.id}`, d, own: talk.own }] : [];
      });
    });
    // The arrow comes closer to the pictures and runs through the middle.
    const arrow = this.arrow();
    const [from] = arrow ? spot(arrow.from) : [];
    const [to] = arrow ? spot(arrow.to) : [];
    const arrowPath = from && to ? throughMiddle(from, to, middle, GAP / 2) : '';
    const drawn = JSON.stringify([lines, arrowPath]);
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.lines.set(lines);
    this.arrowPath.set(arrowPath);
  }

  /** Lets the new whispers fly, but none of those that were there as the page loaded. */
  private fly(whispers: Whisper[]): void {
    const first = !this.flown;
    const flown = this.flown ?? new Set<string>();
    this.flown = new Set(whispers.map(whisperKey));
    if (first) return;
    const fresh = whispers.filter((whisper) => !flown.has(whisperKey(whisper)));
    if (!fresh.length) return;
    const host = this.element.nativeElement;
    const origin = host.getBoundingClientRect();
    const ring = this.ring().nativeElement.getBoundingClientRect();
    const middle = {
      x: ring.left + ring.width / 2 - origin.left,
      y: ring.top + ring.height / 2 - origin.top,
    };
    const picture = (id: string) => {
      const box = host.querySelector(`[data-picture="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      if (!box?.width) return undefined;
      return {
        x: box.left + box.width / 2 - origin.left,
        y: box.top + box.height / 2 - origin.top,
        r: box.width / 2,
      };
    };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const flights = fresh.flatMap((whisper) => {
      const from = picture(whisper.from);
      const to = picture(whisper.to);
      return from && to ? flight(whisper, from, to, middle, still) : [];
    });
    if (flights.length) this.flights.update((now) => [...now, ...flights]);
  }

  protected land(key: string): void {
    this.flights.update((now) => now.filter((flight) => flight.key !== key));
  }

  /** The seat whose token or reminders are open, if any. */
  private picked(what: 'token' | 'markers'): SeatView | undefined {
    const picking = this.picking();
    if (picking?.what !== what) return undefined;
    const views = [...this.seats().flatMap((seat) => seat.view ?? []), ...this.leaderSeats()];
    return views.find((view) => view.person.id === picking.id);
  }

  /** What the circle shows of somebody, from what the game knows. */
  private view(person: Person, { x, y }: { x: number; y: number }, given: SeatInfo): SeatView {
    const info = given;
    const own = person.id === this.store.state()?.you.id;
    const words = describe(person, info, this.contacts, this.i18n);
    // Whoever has stood up during the game may only go back to their own seat.
    const ownSeat = this.store.state()?.stage === 'running' && this.store.state()?.you.ownSeat;
    const takeable = !!person.free && this.canTakeOver() && (!ownSeat || ownSeat === person.id);
    return {
      ...info,
      person,
      x,
      y,
      unread: unreadFrom(person, info, this.contacts),
      talking: this.contacts.isBusy(person.id),
      status: [...words, ...(own ? [this.i18n.t('room.circle.you')] : [])].join(', '),
      takeable,
      own,
      // Whom you could talk with or write to, by buttons at the picture.
      reachable: !own && !takeable && !person.free,
    };
  }

  protected press(view: SeatView): void {
    if (view.takeable) {
      this.takeOver(view.person);
    } else {
      const id = view.person.id;
      this.selected.update((selected) => (selected === id ? null : id));
    }
  }

  protected sit(seat: number): void {
    const you = this.store.state()?.you.id;
    if (!you) return;
    this.wanted = seat;
    this.store.send({ type: 'sit', target: you, seat });
  }

  /** Sits down on a free seat, with everything that belongs to it. */
  protected takeOver(person: Person): void {
    this.wanted = this.store.seats().indexOf(person);
    this.store.send({ type: 'takeOver', target: person.id });
  }
}
