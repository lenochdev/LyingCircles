import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import {
  LucideDynamicIcon,
  LucideHand,
  LucideHeadphoneOff,
  LucideMail,
  LucideMessagesSquare,
  LucideMicOff,
  LucideSkull,
  LucideWifiOff,
} from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Voice } from '../core/voice';
import { Avatar } from './avatar';
import { LeaveTalk } from './leave-talk';
import type { Badge, HandAction, SeatInfo, SeatSkull } from './circle';
import { Shortcuts } from './keyboard';
import { RoleToken, opens } from './role-token';
import { SeatActions } from './seat-actions';
import { SeatMarks } from './seat-markers';

/** Somebody at the table as the circle shows them, and what goes with them. */
export interface SeatView extends Omit<SeatInfo, 'status'> {
  person: Person;
  /** The direction from the middle of the circle, which the reminders go in. */
  x: number;
  y: number;
  /** Everything that is only visible otherwise, in words. */
  status: string;
  unread: number;
  talking: boolean;
  /** Whether you can sit down here from the gallery. */
  takeable: boolean;
  /** Whether it is you. */
  own: boolean;
  /** Whether you could talk with them or write to them, by buttons at the picture. */
  reachable: boolean;
}

/**
 * The picture of somebody at the table, with the name, the role token, the
 * reminders and, while selected, the buttons to talk, to write and to open the
 * menu of the game about the person. Your own has
 * the way out of your talk while you are in one. It needs a positioned parent
 * and --picture, the width of the picture.
 */
@Component({
  selector: 'app-seat',
  imports: [
    Avatar,
    LeaveTalk,
    LucideDynamicIcon,
    LucideHand,
    LucideHeadphoneOff,
    LucideMail,
    LucideMessagesSquare,
    LucideMicOff,
    LucideSkull,
    LucideWifiOff,
    RoleToken,
    SeatActions,
    SeatMarks,
    TranslatePipe,
  ],
  template: `
    @let seat = view();
    @let person = seat.person;
    <button
      type="button"
      class="flex w-full flex-col items-center rounded-xl text-xs leading-tight @lg:text-sm"
      [class.group]="seat.takeable"
      [class.cursor-copy]="shortcuts.inviting() && !seat.own"
      [attr.aria-pressed]="seat.takeable ? null : selected()"
      (click)="press()"
    >
      <!-- The circle draws who talks with whom from here. -->
      <span
        class="relative w-(--picture)"
        [class.vote-turn]="seat.voteTurn"
        [attr.data-picture]="person.id"
      >
        <app-avatar
          class="outline-ink w-full text-base @lg:text-3xl"
          [class.outline-2]="selected()"
          [class.outline-offset-4]="selected()"
          [class.opacity-60]="person.free"
          [person]="person"
          [lit]="seat.lit"
          [priority]="true"
        />
        <!-- Like the button at your own picture, and where it is. A vote is larger and shines. -->
        @if (raised(); as raised) {
          <span
            class="bg-lamp text-night border-lamp absolute top-[calc(var(--picture)*0.15-var(--act)/2)] left-[calc(var(--picture)*0.15-var(--act)/2)] flex aspect-square w-(--act) items-center justify-center rounded-full border-2 text-[length:calc(var(--act)*0.5)] shadow-lg [--act:max(1.5rem,var(--picture)*0.3)]"
            [class.vote-hand]="raised.vote"
            [attr.title]="
              raised.place
                ? ('room.circle.hand' | translate: { place: raised.place })
                : ('room.circle.handUp' | translate)
            "
            aria-hidden="true"
          >
            <svg lucideHand size="1em"></svg>
            @if (raised.place) {
              <span
                class="bg-night text-lamp border-lamp absolute -right-[0.35em] -bottom-[0.35em] min-w-[1.5em] rounded-full border px-[0.2em] text-[0.6em] leading-[1.4em] font-bold"
                >{{ raised.place }}</span
              >
            }
            <!-- How far the count had come when this hand was counted. -->
            @if (raised.count !== undefined) {
              <span
                class="vote-count bg-ink text-night border-night absolute -right-[0.55em] -bottom-[0.55em] min-w-[1.6em] rounded-full border-2 px-[0.2em] text-[0.75em] leading-[1.45em] font-extrabold tabular-nums"
                >{{ raised.count }}</span
              >
            }
          </span>
        }
        <!-- At the top, between the hand and the badges, as large as the hand. -->
        <!-- Once, when the person is banished. -->
        @for (flash of [seat.banished ?? 0]; track flash) {
          @if (flash > 0) {
            <span
              class="banish-flash text-evil pointer-events-none absolute inset-0 flex items-center justify-center rounded-full"
              aria-hidden="true"
            >
              <svg lucideSkull class="size-1/2"></svg>
            </span>
          }
        }
        @if (seat.doomed && !skullShown()) {
          @let doomed = seat.doomed;
          <span
            class="bg-evil text-night border-night absolute -top-[calc(var(--act)*0.35)] left-1/2 flex aspect-square w-(--act) -translate-x-1/2 items-center justify-center rounded-full border-2 text-[length:calc(var(--act)*0.55)] shadow-lg [--act:max(1.5rem,var(--picture)*0.3)]"
            [attr.title]="doomed"
            aria-hidden="true"
          >
            <svg lucideSkull size="1em"></svg>
          </span>
        }
        <!-- Across from the badges of the game, and like them. -->
        @if (presence(); as presence) {
          <span
            class="bg-ink text-night absolute -top-2 -left-2 flex rounded-full p-1 text-sm @lg:top-[4%] @lg:left-[4%] @lg:p-1.5 @lg:text-base"
            [attr.title]="'room.circle.' + presence | translate"
            aria-hidden="true"
          >
            @switch (presence) {
              @case ('offline') {
                <svg lucideWifiOff size="1em" strokeWidth="3"></svg>
              }
              @case ('muted') {
                <svg lucideMicOff size="1em" strokeWidth="3"></svg>
              }
              @default {
                <svg lucideHeadphoneOff size="1em" strokeWidth="3"></svg>
              }
            }
          </span>
        }
        @if (seat.badges?.length) {
          <span
            class="bg-ink text-night absolute -top-2 -right-2 flex gap-1 rounded-full p-1 text-sm @lg:top-[4%] @lg:right-[4%] @lg:p-1.5 @lg:text-base"
          >
            @for (badge of seat.badges; track $index) {
              @let shown = badgeOf(badge);
              <svg
                [lucideIcon]="shown.icon"
                size="1em"
                strokeWidth="3"
                [attr.data-tip]="shown.tip || null"
              ></svg>
            }
          </span>
        }
        <!-- While selected, the buttons beside the token say the same. -->
        @if (!selected() || !seat.reachable) {
          @if (seat.unread) {
            <span
              class="bg-ink text-night absolute bottom-1 -left-2 flex items-center gap-1 rounded-full px-2 py-0.5 font-bold @lg:bottom-[14%] @lg:left-0"
              aria-hidden="true"
            >
              <svg lucideMail size="1.1em" strokeWidth="2.5"></svg>
              {{ seat.unread }}
            </span>
          } @else if (seat.talking && !seat.own) {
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
        [class]="seat.own ? 'bg-ink text-night' : 'bg-night'"
        [class.text-muted]="person.away"
        class="relative -mt-1 max-w-full truncate rounded px-1 font-medium @lg:-mt-2.5"
        >{{ person.name }}</span
      >
      @if (seat.status) {
        <span class="sr-only">, {{ seat.status }}</span>
      }
      <!-- Being offline is in the status already. -->
      @if (presence() === 'muted' || presence() === 'noVoice') {
        <span class="sr-only">, {{ 'room.circle.' + presence() | translate }}</span>
      }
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
        <span class="bg-night text-lamp max-w-full truncate rounded px-1">{{ seat.note }}</span>
      }
    </button>
    <!-- Up on the left of your picture, where others show their hand. -->
    @if (ownHand(); as hand) {
      <button
        type="button"
        class="absolute top-[calc(var(--picture)*0.15-var(--act)/2)] left-[calc(50%-var(--picture)*0.35-var(--act)/2)] flex aspect-square w-(--act) items-center justify-center rounded-full border-2 text-[length:calc(var(--act)*0.5)] shadow-lg transition-colors [--act:max(1.5rem,var(--picture)*0.3)]"
        [class.vote-hand]="seat.hand && hand.up"
        [class]="
          hand.up
            ? 'bg-lamp text-night border-lamp'
            : 'bg-night text-lamp border-lamp hover:bg-lamp hover:text-night'
        "
        [attr.aria-pressed]="hand.up"
        [attr.aria-label]="hand.label"
        aria-keyshortcuts="Space"
        [title]="
          'room.keys.with' | translate: { action: hand.label, key: 'room.keys.space' | translate }
        "
        (click)="hand.toggle()"
      >
        <svg lucideHand size="1em"></svg>
      </button>
    }
    <!-- At the top of the picture, in the place of the skull of whoever goes at the end of the day. -->
    @if (selected() && seat.skulls?.length) {
      <span
        class="absolute -top-[calc(var(--act)*0.35)] left-1/2 flex -translate-x-1/2 gap-1 [--act:max(1.5rem,var(--picture)*0.3)]"
      >
        @for (skull of seat.skulls; track skull.kind) {
          <button
            type="button"
            [class]="skullClass(skull, true)"
            [attr.aria-pressed]="skull.pressed ?? null"
            [attr.aria-label]="skull.label"
            [title]="skull.label"
            (click)="skull.run?.()"
          >
            <svg lucideSkull size="1em"></svg>
          </button>
        }
      </span>
    } @else if (seat.skull; as skull) {
      @if (skull.run) {
        <button
          type="button"
          class="absolute -top-[calc(var(--act)*0.35)] left-1/2 -translate-x-1/2 [--act:max(1.5rem,var(--picture)*0.3)]"
          [class]="skullClass(skull, true)"
          [attr.aria-label]="skull.label"
          [title]="skull.label"
          (click)="skull.run()"
        >
          <svg lucideSkull size="1em"></svg>
        </button>
      } @else {
        <span
          class="absolute -top-[calc(var(--act)*0.35)] left-1/2 -translate-x-1/2 [--act:max(1.5rem,var(--picture)*0.3)]"
          [class]="skullClass(skull, false)"
          [title]="skull.label"
          aria-hidden="true"
        >
          <svg lucideSkull size="1em"></svg>
        </span>
      }
    }
    <!-- While you are in a talk, down on the left of your picture, across from the role token. -->
    @if (seat.own) {
      <app-leave-talk
        class="absolute top-[calc(var(--picture)*0.85-var(--act)/2)] left-[calc(50%-var(--picture)*0.35-var(--act)/2)]"
      />
    }
    <!-- In a row with the role token, to its left, on the picture. -->
    @if (selected() && (seat.reachable || seat.menu)) {
      <app-seat-actions
        class="absolute top-[calc(var(--picture)*0.75-var(--act)/2)] right-[calc(50%-var(--picture)*0.17)]"
        [person]="person"
        [reachable]="seat.reachable"
        [unread]="seat.unread"
        [menu]="seat.menu"
        (menuToggled)="menuToggled.emit()"
      />
    }
    <!-- Beside the picture, down on the right, clear of the badges and the name. It turns up when the role is handed to you. -->
    @if (seat.token; as token) {
      @for (flash of [token.flash ?? 0]; track flash) {
        @if (opens(token)) {
          <button
            type="button"
            class="absolute top-[calc(var(--picture)*0.52)] left-[calc(50%+var(--picture)*0.2)] w-[max(1.5rem,var(--picture)*0.46)] rounded-full transition-[filter,opacity] duration-700"
            [class.token-dealt]="flash > 0"
            [class.token-covered]="seat.covered"
            [class.fog]="person.away"
            [attr.aria-label]="
              'room.token.button'
                | translate
                  : {
                      name: person.name,
                      role: token.name ?? ('room.token.unknown' | translate),
                    }
            "
            (click)="picked.emit('token')"
          >
            <app-role-token class="w-full" [token]="token" />
          </button>
        } @else {
          <!-- Only in the way of the picture to show what the role does. -->
          <app-role-token
            class="absolute top-[calc(var(--picture)*0.52)] left-[calc(50%+var(--picture)*0.2)] w-[max(1.5rem,var(--picture)*0.46)] transition-[filter,opacity] duration-700"
            [class.pointer-events-none]="!token.about"
            [class.token-dealt]="flash > 0"
            [class.token-covered]="seat.covered"
            [class.fog]="person.away"
            aria-hidden="true"
            [token]="token"
          />
        }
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
          [shown]="selected()"
          (opened)="picked.emit('markers')"
        />
      }
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Seat {
  private readonly store = inject(RoomStore);
  private readonly voice = inject(Voice);
  private readonly i18n = inject(I18n);
  protected readonly shortcuts = inject(Shortcuts);
  protected readonly opens = opens;

  /** Whether a skull of whoever is out, or the buttons for it, are at the top of the picture. */
  protected skullShown(): boolean {
    const seat = this.view();
    return !!seat.skull || (this.selected() && !!seat.skulls?.length);
  }

  /**
   * How a skull looks: on whoever is out like the dead, faded once they have no vote
   * left; dashed while killed and not shown yet. A button lights up to the touch.
   */
  protected skullClass(skull: SeatSkull, button: boolean): string {
    const base =
      'flex aspect-square w-(--act) items-center justify-center rounded-full border-2 text-[length:calc(var(--act)*0.55)] shadow-lg transition-[color,background-color,opacity]';
    const dashed = skull.kind === 'killed' ? 'border-dashed' : '';
    const look = skull.pressed
      ? 'bg-ink text-night border-ink'
      : skull.offer || skull.kind === 'killed'
        ? 'bg-night/80 text-ink/70 border-ink/60'
        : 'bg-night text-ink border-ink';
    const touch = button ? 'hover:bg-ink hover:text-night hover:opacity-100' : '';
    return `${base} ${look} ${dashed} ${skull.spent ? 'opacity-30' : ''} ${touch}`;
  }

  /** A symbol on the picture, with its tip if it has one. */
  protected badgeOf(badge: NonNullable<SeatInfo['badges']>[number]): Badge {
    return 'tip' in badge ? badge : { icon: badge, tip: '' };
  }

  readonly view = input.required<SeatView>();
  readonly selected = input(false);
  /** The picture was chosen: to select the person, or to take the seat over. */
  readonly pressed = output<void>();
  /** The role token or the reminders are to be changed. */
  readonly picked = output<'token' | 'markers'>();
  /** The menu of the game about the person is to be opened or closed. */
  readonly menuToggled = output<void>();

  /**
   * Whether somebody else is offline, always, and by day also whether they
   * have muted or are not in the voice chat where you are. At night nobody is
   * to notice who speaks where, so microphones are not shown then.
   */
  protected readonly presence = computed((): 'offline' | 'muted' | 'noVoice' | undefined => {
    const { person, own, voteHand } = this.view();
    if (own || person.free) return undefined;
    // A raised hand takes the place, and in a vote it matters most.
    if (voteHand && this.raised()) return undefined;
    if (!person.online) return 'offline';
    if (this.raised()) return undefined;
    if (this.store.night() || person.away || this.voice.status() !== 'on') return undefined;
    const mic = this.voice.mics().get(person.id);
    if (mic === undefined) return 'noVoice';
    return mic ? undefined : 'muted';
  });

  /**
   * The raised hand of somebody else who is online, with its place among
   * those who ask for the word. In a vote by hands it is the vote, without a
   * place but with the count once it is counted, and the hands that ask for the
   * word are not shown meanwhile. Your own vote shows here once it is fixed.
   */
  protected readonly raised = computed(
    (): { place: number; vote?: boolean; count?: number } | undefined => {
      const { person, own, voteHand, voteCount } = this.view();
      if (person.free) return undefined;
      if (voteHand !== undefined) {
        if (!voteHand || (own && this.ownHand())) return undefined;
        return { place: 0, vote: true, count: voteCount };
      }
      if (own || !person.online) return undefined;
      return person.hand ? { place: person.hand } : undefined;
    },
  );

  /**
   * The hand at your own picture, for players: it asks for the word, unless
   * the game gives it another meaning, such as a vote.
   */
  protected readonly ownHand = computed((): HandAction | undefined => {
    const seat = this.view();
    if (!seat.own || seat.person.free || this.store.isLeader() || this.store.inGallery()) {
      return undefined;
    }
    if (seat.hand !== undefined) return seat.hand ?? undefined;
    const up = !!seat.person.hand;
    return {
      up,
      label: this.i18n.t(up ? 'room.circle.lowerHand' : 'room.circle.raiseHand'),
      toggle: () => this.store.send({ type: 'hand', on: !up }),
    };
  });

  constructor() {
    // Space does what the hand at your own picture does, see Shortcuts.
    let registered = false;
    effect(() => {
      const own = this.view().own;
      if (own || registered) this.shortcuts.hand.set(own ? this.ownHand() : undefined);
      registered = own;
    });
    inject(DestroyRef).onDestroy(() => {
      if (registered) this.shortcuts.hand.set(undefined);
    });
  }

  /** After Enter, a click on somebody asks them to talk alone, see Shortcuts. */
  protected press(): void {
    const { person, own, takeable } = this.view();
    if (this.shortcuts.inviting() && !takeable) {
      if (own) this.shortcuts.inviting.set(false);
      else this.shortcuts.talkTo(person);
      return;
    }
    this.pressed.emit();
  }
}
