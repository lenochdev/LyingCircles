import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  signal,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';
import { LucideIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Contacts } from './contact/contacts';
import { Leaders } from './leaders';
import { MarkerPicker, MarkerTarget } from './marker-picker';
import { SeatToken, TokenChoice } from './role-token';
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
  /** Symbols on the picture. */
  badges?: LucideIcon[];
  /** The token beside the picture, in games with roles. */
  token?: SeatToken;
  /** The reminders by the picture, in games with roles. */
  markers?: SeatMarkers;
  note?: string;
  /** New messages from this person, apart from those in the chat. */
  unread?: number;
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
    ...rest,
    contacts.isBusy(person.id)
      ? i18n.t('room.circle.talking')
      : person.away
        ? i18n.t('room.circle.away')
        : '',
    unread ? i18n.t('room.circle.unread', { count: unread }) : '',
  ].filter(Boolean);
}

/** While you cover your secrets, tokens are blank and reminders gone. */
export function visibleInfo(store: RoomStore, info: SeatInfo): SeatInfo {
  if (!store.covered() || store.state()?.stage !== 'running') return info;
  return { ...info, token: info.token && {}, markers: undefined };
}

function tokenWords(token: SeatToken | undefined, i18n: I18n): string {
  if (!token?.name) return '';
  return token.noted ? i18n.t('room.token.noted', { role: token.name }) : token.name;
}

function unreadFrom(person: Person, info: SeatInfo, contacts: Contacts): number {
  return (info.unread ?? 0) + (contacts.unread().get(person.id) ?? 0);
}

/** The people around the table. The content of the element goes in the middle. */
@Component({
  selector: 'app-circle',
  imports: [Leaders, MarkerPicker, Seat, TokenPicker, TranslatePipe],
  template: `
    <app-leaders
      class="absolute top-0 left-0 max-md:hidden"
      [size]="0.75 * size()"
      [seats]="leaderSeats()"
      [selected]="selected()"
      (pressed)="press($event)"
      (picked)="picking.set($event)"
    />
    <!-- In the middle, unless --shift moves it aside, see board.ts. -->
    <div class="@container mx-auto aspect-square w-(--circle) translate-x-(--shift)">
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
        <ul #list [attr.aria-label]="'room.circle.circle' | translate">
          @for (seat of seats(); track seat.view?.person?.id ?? $index) {
            <li
              class="group/seat absolute top-[calc(50%+var(--y)*var(--radius))] left-[calc(50%+var(--x)*var(--radius))] z-10 w-(--seat) -translate-1/2 transition-all duration-700"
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
    <app-token-picker [target]="tokenTarget()" [choices]="choices()" (closed)="picking.set(null)" />
    <app-marker-picker [target]="markerTarget()" (closed)="picking.set(null)" />
  `,
  host: {
    class: '@container relative flex flex-col justify-center xl:h-full',
    '[style.--circle]': 'circle',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Circle {
  protected readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly i18n = inject(I18n);

  readonly info = input.required<(person: Person) => SeatInfo>();
  /** What to show at those who lead, if anything. */
  readonly leaderInfo = input<(person: Person) => SeatInfo>();
  /** The roles that tokens can be set to. */
  readonly choices = input<readonly TokenChoice[]>([]);
  readonly selected = model<string | null>(null);

  /** As large as possible, but as far from the left as --beside from the right, see board.ts. */
  protected readonly circle = 'min(100cqw - 2 * var(--beside, 0px), 64rem, 100dvh - 2rem)';
  protected readonly size = computed(() => seatSize(this.store.seats().length));
  /** Empty seats only exist in the lobby, where everybody but the leaders can take one. */
  protected readonly canSit = computed(() => !this.store.isLeader());
  /** Free seats are for those in the gallery who do not know everything. */
  private readonly canTakeOver = computed(
    () =>
      this.store.inGallery() && !this.store.seesAll() && this.store.state()?.stage === 'running',
  );
  protected readonly own = computed(() =>
    this.store.seats().findIndex((p) => p && p.id === this.store.state()?.you.id),
  );
  protected readonly seats = computed(() => {
    const seats = this.store.seats();
    const bottom = this.store.state()?.sameView ? 0 : this.own();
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
    return seat?.token?.set ? { name: seat.person.name, own: seat.own, token: seat.token } : null;
  });
  protected readonly markerTarget = computed((): MarkerTarget | null => {
    const seat = this.picked('markers');
    return seat?.markers ? { name: seat.person.name, own: seat.own, markers: seat.markers } : null;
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

  /** The seat whose token or reminders are open, if any. */
  private picked(what: 'token' | 'markers'): SeatView | undefined {
    const picking = this.picking();
    if (picking?.what !== what) return undefined;
    const views = [...this.seats().flatMap((seat) => seat.view ?? []), ...this.leaderSeats()];
    return views.find((view) => view.person.id === picking.id);
  }

  /** What the circle shows of somebody, from what the game knows. */
  private view(person: Person, { x, y }: { x: number; y: number }, given: SeatInfo): SeatView {
    const info = visibleInfo(this.store, given);
    const own = person.id === this.store.state()?.you.id;
    const words = describe(person, info, this.contacts, this.i18n);
    const takeable = !!person.free && this.canTakeOver();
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

  /** Sits down on a seat that somebody has left during the game. */
  protected takeOver(person: Person): void {
    this.wanted = this.store.seats().indexOf(person);
    this.store.send({ type: 'takeOver', target: person.id });
  }
}
