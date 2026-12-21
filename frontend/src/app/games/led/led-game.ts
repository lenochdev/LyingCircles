import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { LucideCheck, LucideCrosshair, LucideHourglass, LucideMegaphone } from '@lucide/angular';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { Board } from '../../room/board';
import { ProfileMenu } from '../../room/profile-menu';
import { Arrow, Circle, HandAction, SeatInfo, SeatSkull, Sweep } from '../../room/circle';
import { CommSettings } from '../../room/contact/comm-settings';
import { ContactPanel } from '../../room/contact/contact-panel';
import { GalleryPanel } from '../../room/gallery-panel';
import { TalkButton } from '../../room/contact/talk-button';
import { People } from '../../room/people';
import { Settings } from '../../room/settings';
import { StartMenu } from '../../room/start-menu';
import { RoomsMenu } from '../../room/rooms-menu';
import { Bluffs } from './bluffs';
import { Catalog } from './catalog';
import { NightOrder } from './night-order';
import { VoteHistory } from './vote-history';
import { Center } from './center';
import { Controls } from './controls';
import { DayLog } from './day-log';
import { HouseRules } from './house-rules';
import { LeaderChat } from './leader-chat';
import { Modifiers } from './modifiers';
import { LedSounds } from './led-sounds';
import { Led, upperFirst } from './led';
import { LedTokens } from './led-tokens';
import { NightList } from './night-list';
import { Notes } from './notes';
import { PersonEditor } from './person-editor';
import { QuestionCard } from './question-card';
import { RoleBook } from './role-book';
import { RoleCard } from './role-card';
import { ChosenRoles } from './chosen-roles';
import { RoleChoice } from './role-choice';
import { RoleSetup } from './role-setup';
import { StartPanel } from './start-panel';
import { TableInfo } from './table-info';
import { Thread } from './thread';
import { EndPanel } from './end-panel';
import { isCounted, nextSeat } from './votes';

/** Games with nights and days that a human leads. */
/** How long the hand of the clock takes to jump on to the next seat, in milliseconds. */
const TICK_MS = 120;

@Component({
  selector: 'app-led-game',
  imports: [
    Bluffs,
    Board,
    Center,
    ChosenRoles,
    Circle,
    CommSettings,
    ContactPanel,
    Controls,
    DayLog,
    EndPanel,
    GalleryPanel,
    HouseRules,
    LeaderChat,
    Modifiers,
    NightList,
    NightOrder,
    Notes,
    People,
    PersonEditor,
    ProfileMenu,
    QuestionCard,
    RoleBook,
    RoleCard,
    RoleSetup,
    RoomsMenu,
    Settings,
    StartMenu,
    StartPanel,
    TableInfo,
    TalkButton,
    Thread,
    VoteHistory,
  ],
  providers: [Catalog, Led, LedSounds, LedTokens, RoleChoice],
  template: `
    <app-board>
      <app-circle
        [info]="info()"
        [leaderInfo]="leaderInfo()"
        [choices]="tokens.choices()"
        [arrow]="arrow()"
        [sweep]="sweep()"
        [(selected)]="selected"
        (menuToggled)="toggleMenu()"
      >
        <app-led-center [selected]="selected()" />
      </app-circle>
      <app-profile-menu corner />
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-vote-history corner />
      <app-chosen-roles corner />
      <app-modifiers left-edge />
      <app-bluffs left-edge />
      <app-rooms-menu left-edge [confined]="confined()" />
      <app-role-book right-edge />
      <app-night-order right-edge />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-role-setup menu />
          }
          <app-house-rules />
          <app-comm-settings />
          @if (store.state()?.stage === 'lobby') {
            <app-start-menu start><app-start-panel /></app-start-menu>
          } @else if (store.state()?.stage === 'running' && led.set()) {
            <app-start-menu start [label]="endLabel()">
              <app-end-panel />
            </app-start-menu>
          }
        </app-settings>
      }
      <app-gallery-panel />
      <app-question-card />
      @if (store.isLeader()) {
        @if (store.state()?.stage !== 'lobby') {
          <app-controls (picked)="open($event)" />
        }
        @if (editedPlayer(); as person) {
          <app-person-editor [person]="person" (closed)="editing.set(false)" />
        }
        @if (led.state()?.phase === 'night') {
          <app-night-list (picked)="open($event)" />
        }
      } @else if (!store.inGallery()) {
        <app-role-card />
        <app-notes />
      }
      <app-table-info />
      <app-day-log />
      @if (store.isLeader()) {
        <app-leader-chat dock [selected]="selected()" />
      } @else {
        <app-contact-panel
          dock
          [selected]="selected()"
          [fromLeaders]="store.inGallery() ? undefined : led.unread(store.state()?.you?.id ?? '')"
        >
          <app-thread />
          @for (leader of store.leaders(); track leader.id) {
            <app-talk-button [person]="leader" />
          }
        </app-contact-panel>
      }
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LedGame {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);
  /** Only there to make its sounds. */
  protected readonly sounds = inject(LedSounds);

  protected readonly selected = signal<string | null>(null);
  protected readonly selectedPlayer = computed(() => this.led.player(this.selected() ?? undefined));
  /**
   * Whether the leaders have opened the menu about the selected player, by the button at
   * the picture. It goes along when they select somebody else, until they select nobody.
   */
  protected readonly editing = linkedSignal<string | null, boolean>({
    source: this.selected,
    computation: (selected, previous) => !!selected && !!previous?.value,
  });
  protected readonly editedPlayer = computed(() => {
    const player = this.editing() ? this.selectedPlayer() : undefined;
    return player && (this.led.running() || !!player.given) ? player : undefined;
  });

  protected readonly tokens = inject(LedTokens);

  /** From who nominates to whom, while the vote goes on. */
  protected readonly arrow = computed((): Arrow | undefined => {
    const vote = this.led.vote();
    return vote?.by && vote.target ? { from: vote.by, to: vote.target } : undefined;
  });

  /**
   * While hands are counted one seat after another, the hand of the clock jumps on
   * to each seat the moment it is counted, like the second hand of a clock, and
   * waits there for the next. With the last seat it is back where it started, and
   * stays there while the result is shown.
   */
  protected readonly sweep = computed((): Sweep | undefined => {
    const vote = this.led.vote() ?? (this.led.roundDone() ? this.led.shownVote() : undefined);
    const order = vote?.order ?? [];
    if (!vote || !this.led.state()?.rules.clockwise || !order.length) return undefined;
    return { order, at: (vote.locked ?? 0) - 1, ms: TICK_MS };
  });

  protected readonly info = computed(() => {
    // A vote stays for a moment after it is over, to show how it came out.
    const vote = this.led.shownVote();
    const open = this.led.vote();
    const hands = new Set(vote?.hands);
    const counts = vote?.counts ?? {};
    const next = open && nextSeat(open);
    const voters = new Set(this.led.poll()?.voters);
    const words = this.led.words();
    const t = {
      handUp: this.i18n.t('games.led.ledGame.handUp'),
      nextCounted: this.i18n.t('games.led.ledGame.nextCounted'),
      counted: this.i18n.t('games.led.ledGame.counted'),
      countedAt: (count: number) => this.i18n.t('games.led.ledGame.countedAt', { count }),
      voted: this.i18n.t('games.led.ledGame.voted'),
      exiled: this.i18n.t('games.led.ledGame.exiled'),
      travelling: this.i18n.t('games.led.ledGame.travelling'),
      covered: this.i18n.t('games.led.ledGame.covered'),
      hasNominated: this.i18n.t('games.led.ledGame.hasNominated'),
      wasNominated: this.i18n.t('games.led.ledGame.wasNominated'),
      killed: this.i18n.t('games.led.ledGame.killed'),
      out: (votes: number) =>
        this.i18n.t('games.led.ledGame.out', { out: upperFirst(words?.dead ?? ''), votes }),
      skull: (key: string, name: string) => this.i18n.t(`games.led.ledGame.skull.${key}`, { name }),
      doomed: this.i18n.t('games.led.ledGame.doomed', {
        banished: this.led.words()?.banished ?? '',
      }),
    };
    const doomed = this.led.doomed();
    const seat = this.tokens.seat();
    const editing = this.editing();
    const selected = this.selected();
    // While the roles are uncovered after the end, the leaders see whose are left.
    const unveiled = this.led.unveiling() ? new Set(this.led.state()?.unveiled) : undefined;
    const leads = this.store.isLeader();
    const running = this.led.running();
    const night = this.led.state()?.phase === 'night';
    const banishedNow = this.led.banishedNow();
    const setAlive = (target: string, on: boolean) =>
      this.led.send({ type: 'setAlive', target, on });
    const setKilled = (target: string, on: boolean) =>
      this.led.send({ type: 'setKilled', target, on });
    // The game masters keep watch over who has nominated today and who was
    // nominated: the game does not stop anybody.
    const today = leads && this.led.state()?.phase === 'day' ? this.led.state()?.nominations : [];
    const nominators = new Set(today?.filter((n) => !n.exile).map((n) => n.by));
    const nominees = new Set(today?.filter((n) => !n.exile).map((n) => n.target));
    // In a nomination, the hand at your own picture votes, if you may.
    const me = this.store.state()?.you.id;
    const voteHand = (): HandAction | null => {
      if (!this.led.state()?.mayVote) return null;
      const up = !!me && hands.has(me);
      return {
        up,
        label: this.i18n.t(up ? 'games.led.ledGame.lowerVote' : 'games.led.ledGame.raiseVote'),
        toggle: () => this.led.send({ type: 'raiseHand', on: !up }),
      };
    };
    return (person: Person): SeatInfo => {
      const player = this.led.player(person.id);
      const role = this.led.role(player?.role);
      const alive = player?.alive ?? true;
      const raised = hands.has(person.id);
      const side = player?.side ?? this.led.roleSide(role);
      const showSide = !!role && !!side;
      const covered = !!(leads && unveiled && player?.role && !unveiled.has(person.id));
      // The skull of whoever is out stays and fades without a vote left. Who was killed
      // in the night only the leaders see, until they show it with a click.
      const votes = player?.ghostVotes ?? 0;
      const killed = alive && !!player?.killed;
      const acts = leads && running && !!player;
      const name = person.name;
      let skull: SeatSkull | undefined;
      if (player && !alive) {
        skull = {
          kind: 'dead',
          spent: votes <= 0 && !(leads && player.freeVote),
          label: acts ? `${t.out(votes)}. ${t.skull('revive', name)}` : t.out(votes),
          run: acts ? () => setAlive(person.id, true) : undefined,
        };
      } else if (killed) {
        skull = {
          kind: 'killed',
          label: t.skull(acts ? 'show' : 'killed', name),
          run: acts ? () => setAlive(person.id, false) : undefined,
        };
      }
      const skulls: SeatSkull[] | undefined =
        acts && alive
          ? [
              {
                kind: 'dead',
                offer: true,
                label: t.skull(killed ? 'show' : 'die', name),
                run: () => setAlive(person.id, false),
              },
              ...(night || killed
                ? [
                    {
                      kind: 'killed' as const,
                      pressed: killed,
                      label: t.skull(killed ? 'unkill' : 'kill', name),
                      run: () => setKilled(person.id, !killed),
                    },
                  ]
                : []),
            ]
          : undefined;
      return {
        lit: alive,
        status: [
          (alive ? words?.alive : words?.dead) ?? '',
          raised ? t.handUp : '',
          next === person.id ? t.nextCounted : '',
          counts[person.id] !== undefined
            ? t.countedAt(counts[person.id])
            : vote && isCounted(vote, person.id)
              ? t.counted
              : '',
          voters.has(person.id) ? t.voted : '',
          doomed === person.id ? t.doomed : '',
          showSide
            ? this.i18n.t('games.led.ledGame.belongsTo', { side: this.led.sideName(side) })
            : '',
          covered ? t.covered : '',
          killed ? t.killed : '',
          player && !alive ? t.out(votes) : '',
          nominators.has(person.id) ? t.hasNominated : '',
          nominees.has(person.id) ? t.wasNominated : '',
        ],
        // Whoever goes at the end of the day, if it stays that way.
        doomed: doomed === person.id ? t.doomed : undefined,
        skull,
        skulls,
        badges: [
          ...(voters.has(person.id) ? [LucideCheck] : []),
          ...(next === person.id ? [LucideHourglass] : []),
          ...(nominators.has(person.id) ? [{ icon: LucideMegaphone, tip: t.hasNominated }] : []),
          ...(nominees.has(person.id) ? [{ icon: LucideCrosshair, tip: t.wasNominated }] : []),
        ],
        ...seat(person),
        covered,
        banished: banishedNow[person.id],
        note: player?.exiled ? t.exiled : player?.traveller ? t.travelling : '',
        unread: this.store.isLeader() ? this.led.unread(person.id) : 0,
        // Once it is over, your hand is no button any more.
        hand: vote && person.id === me ? (open ? voteHand() : null) : undefined,
        voteHand: vote ? raised : undefined,
        voteTurn: next === person.id,
        voteCount: counts[person.id],
        menu:
          this.store.isLeader() && player && (running || !!player.given)
            ? {
                label: this.i18n.t('games.led.ledGame.menu', { name: person.name }),
                open: editing && selected === person.id,
              }
            : undefined,
      };
    };
  });

  protected readonly leaderInfo = computed(() => {
    const seat = this.tokens.leader();
    return (person: Person): SeatInfo => ({ lit: true, status: [], ...seat(person) });
  });

  protected readonly endLabel = computed(() => this.i18n.t('games.led.endPanel.title'));

  protected readonly confined = computed(() => {
    if (this.store.isLeader()) return null;
    if (this.led.state()?.phase === 'night') return this.i18n.t('games.led.ledGame.night');
    if (this.led.vote() || this.led.poll()) {
      return this.i18n.t('games.led.ledGame.vote');
    }
    if (this.led.state()?.talksLocked) return this.i18n.t('games.led.ledGame.locked');
    return null;
  });

  protected toggleMenu(): void {
    this.editing.update((open) => !open);
  }

  /** Selects a player with the menu about them open, where the leaders are needed. */
  protected open(id: string): void {
    this.selected.set(id);
    this.editing.set(true);
  }
}
