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
import { LucideDynamicIcon, LucideIcon, LucideMail, LucideMessagesSquare } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';
import { Contacts } from './contact/contacts';
import { Leaders } from './leaders';
import { MarkerPicker, MarkerTarget } from './marker-picker';
import { RoleToken, SeatToken, TokenChoice } from './role-token';
import { SeatActions } from './seat-actions';
import { SeatMarkers, SeatMarks } from './seat-markers';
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
  imports: [
    Avatar,
    Leaders,
    LucideDynamicIcon,
    LucideMail,
    LucideMessagesSquare,
    MarkerPicker,
    RoleToken,
    SeatActions,
    SeatMarks,
    TokenPicker,
    TranslatePipe,
  ],
  template: `
    <app-leaders class="absolute top-0 left-0 max-md:hidden" [size]="0.75 * size()" />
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
          @for (seat of seats(); track seat.person?.id ?? $index) {
            <li
              class="group/seat absolute top-[calc(50%+var(--y)*var(--radius))] left-[calc(50%+var(--x)*var(--radius))] z-10 w-(--seat) -translate-1/2 transition-all duration-700"
              [class.scale-85]="seat.person?.away"
              [style.--x]="seat.x"
              [style.--y]="seat.y"
            >
              @if (seat.person; as person) {
                <button
                  type="button"
                  class="flex w-full flex-col items-center rounded-xl text-xs leading-tight @lg:text-sm"
                  [class.group]="seat.takeable"
                  [attr.aria-pressed]="seat.takeable ? null : selected() === person.id"
                  (click)="seat.takeable ? takeOver(person) : toggle(person)"
                >
                  <span class="relative w-(--picture)">
                    <app-avatar
                      class="outline-ink w-full text-base @lg:text-3xl"
                      [class.outline-2]="selected() === person.id"
                      [class.outline-offset-4]="selected() === person.id"
                      [class.opacity-60]="person.free"
                      [person]="person"
                      [lit]="seat.lit"
                      [priority]="true"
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
                    <!-- While selected, the buttons beside the token say the same. -->
                    @if (selected() !== person.id || !seat.reachable) {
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
                    }
                  </span>
                  <span
                    [class]="$index === own() ? 'bg-ink text-night' : 'bg-night'"
                    [class.text-muted]="person.away"
                    class="relative -mt-1 max-w-full truncate rounded px-1 font-medium @lg:-mt-2.5"
                    >{{ person.name }}</span><span class="sr-only">, {{ seat.status }}</span>
                  @if (person.free) {
                    <span
                      class="bg-night text-lamp max-w-full truncate rounded px-1 group-hover:underline"
                      aria-hidden="true"
                      >{{ 'room.circle.free' | translate }}</span
                    >
                  }
                  @if (seat.takeable) {
                    <span class="sr-only">{{ 'room.circle.takeOver' | translate }}</span>
                  }
                  @if (seat.note) {
                    <span class="bg-night text-lamp max-w-full truncate rounded px-1">{{
                      seat.note
                    }}</span>
                  }
                </button>
                <!-- In a row with the role token, to its left, on the picture. -->
                @if (selected() === person.id && seat.reachable) {
                  <app-seat-actions
                    class="absolute top-[calc(var(--picture)*0.75-var(--act)/2)] right-[calc(50%-var(--picture)*0.17)]"
                    [person]="person"
                    [unread]="seat.unread"
                  />
                }
                <!-- Beside the picture, down on the right, clear of the badges and the name. -->
                @if (seat.token; as token) {
                  @if (token.set) {
                    <button
                      type="button"
                      class="absolute top-[calc(var(--picture)*0.52)] left-[calc(50%+var(--picture)*0.2)] w-[max(1.5rem,var(--picture)*0.46)] rounded-full transition-[filter,opacity] duration-700"
                      [class.fog]="person.away"
                      [attr.aria-label]="
                        'room.token.button'
                          | translate
                            : {
                                name: person.name,
                                role: token.name ?? ('room.token.unknown' | translate),
                              }
                      "
                      (click)="picking.set({ id: person.id, what: 'token' })"
                    >
                      <app-role-token class="w-full" [token]="token" />
                    </button>
                  } @else {
                    <app-role-token
                      class="pointer-events-none absolute top-[calc(var(--picture)*0.52)] left-[calc(50%+var(--picture)*0.2)] w-[max(1.5rem,var(--picture)*0.46)] transition-[filter,opacity] duration-700"
                      [class.fog]="person.away"
                      aria-hidden="true"
                      [token]="token"
                    />
                  }
                }
                @if (seat.markers; as markers) {
                  @if (markers.list.length || markers.add) {
                    <app-seat-markers
                      class="transition-[filter,opacity] duration-700"
                      [class.fog]="person.away"
                      [markers]="markers"
                      [name]="person.name"
                      [x]="seat.x"
                      [y]="seat.y"
                      [token]="!!seat.token"
                      [shown]="selected() === person.id"
                      (opened)="picking.set({ id: person.id, what: 'markers' })"
                    />
                  }
                }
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
    return seats.map((person, i) => {
      if (!person) return { ...directions[i], person };
      const info = visibleInfo(this.store, this.info()(person));
      const unread = unreadFrom(person, info, this.contacts);
      const talking = this.contacts.isBusy(person.id);
      const words = describe(person, info, this.contacts, this.i18n);
      const you = i === this.own() ? [this.i18n.t('room.circle.you')] : [];
      const status = [...words, ...you].join(', ');
      const takeable = !!person.free && this.canTakeOver();
      const own = i === this.own();
      // Whom you could talk with or write to, by buttons at the picture.
      const reachable = !own && !takeable && !person.free;
      return {
        ...directions[i],
        person,
        ...info,
        unread,
        talking,
        status,
        takeable,
        own,
        reachable,
      };
    });
  });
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
  private picked(what: 'token' | 'markers') {
    const picking = this.picking();
    if (picking?.what !== what) return undefined;
    const seat = this.seats().find((seat) => seat.person?.id === picking.id);
    return seat?.person ? { ...seat, person: seat.person } : undefined;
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

  /** Sits down on a seat that somebody has left during the game. */
  protected takeOver(person: Person): void {
    this.wanted = this.store.seats().indexOf(person);
    this.store.send({ type: 'takeOver', target: person.id });
  }
}
