import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideCheck, LucideHand, LucideHourglass } from '@lucide/angular';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { Board } from '../../room/board';
import { CharacterMenu } from '../../room/character-menu';
import { Circle, SeatInfo } from '../../room/circle';
import { CommSettings } from '../../room/contact/comm-settings';
import { ContactPanel } from '../../room/contact/contact-panel';
import { GalleryPanel } from '../../room/gallery-panel';
import { TalkButton } from '../../room/contact/talk-button';
import { People } from '../../room/people';
import { SeatToken, TokenChoice, tokenFor } from '../../room/role-token';
import { Settings } from '../../room/settings';
import { RoomsMenu } from '../../room/rooms-menu';
import { VoiceMenu } from '../../room/voice-menu';
import { Catalog } from './catalog';
import { Center } from './center';
import { Controls } from './controls';
import { DayLog } from './day-log';
import { HouseRules } from './house-rules';
import { LeaderChat } from './leader-chat';
import { Led } from './led';
import { NightList } from './night-list';
import { Notes } from './notes';
import { PersonEditor } from './person-editor';
import { QuestionCard } from './question-card';
import { RoleBook } from './role-book';
import { RoleCard } from './role-card';
import { RoleChoice } from './role-choice';
import { RoleSetup } from './role-setup';
import { StartPanel } from './start-panel';
import { TableInfo } from './table-info';
import { Thread } from './thread';
import { Toolbox } from './toolbox';
import { isCounted, nextSeat } from './votes';

/** Games with nights and days that a human leads. */
@Component({
  selector: 'app-led-game',
  imports: [
    Board,
    Center,
    CharacterMenu,
    Circle,
    CommSettings,
    ContactPanel,
    Controls,
    GalleryPanel,
    DayLog,
    HouseRules,
    LeaderChat,
    NightList,
    Notes,
    People,
    PersonEditor,
    QuestionCard,
    RoleBook,
    RoleCard,
    RoleSetup,
    Settings,
    RoomsMenu,
    StartPanel,
    TableInfo,
    TalkButton,
    Thread,
    Toolbox,
    VoiceMenu,
  ],
  providers: [Catalog, Led, RoleChoice],
  template: `
    <app-board>
      <app-circle [info]="info()" [choices]="choices()" [(selected)]="selected">
        <app-led-center [selected]="selected()" />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner [place]="led.spaceName(store.state()?.you?.space)" />
      <app-character-menu corner />
      <app-rooms-menu corner [confined]="confined()" />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-role-setup menu />
          }
          @if (store.state()?.stage === 'lobby') {
            <app-house-rules />
          }
          <app-comm-settings />
          @if (store.state()?.stage === 'lobby') {
            <app-start-panel foot />
          }
        </app-settings>
      }
      <app-gallery-panel />
      @if (store.isLeader()) {
        @if (store.state()?.stage !== 'lobby') {
          <app-controls (picked)="selected.set($event)" />
        }
        <app-question-card />
        @if (selectedPlayer(); as person) {
          <app-person-editor [person]="person" (closed)="selected.set(null)" />
        }
        @if (led.state()?.phase === 'night') {
          <app-night-list (picked)="selected.set($event)" />
        }
        @if (store.state()?.stage !== 'ended') {
          <app-toolbox />
        }
      } @else if (!store.inGallery()) {
        <app-question-card />
        <app-role-card />
        <app-notes />
      }
      <app-table-info />
      <app-day-log />
      <app-role-book edge />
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

  protected readonly selected = signal<string | null>(null);
  protected readonly selectedPlayer = computed(() => this.led.player(this.selected() ?? undefined));

  /** The roles people can have, by group, for the tokens. */
  protected readonly choices = computed<TokenChoice[]>(() =>
    this.led.playable().flatMap((group) =>
      group.roles.map((role) => ({
        id: role.id,
        name: this.i18n.local(role.name),
        tone: group.side,
        group: this.i18n.local(group.name),
      })),
    ),
  );

  /**
   * The leaders' tokens are the roles, which they change in the person editor.
   * During the game your own token is the role you note on your role card.
   */
  private readonly ownToken = computed<SeatToken | undefined>(() => {
    const state = this.led.state();
    if (this.store.state()?.stage !== 'running' || this.store.isLeader() || this.store.inGallery())
      return undefined;
    const role = this.led.role(state?.role);
    return {
      name: role && this.i18n.local(role.name),
      tone: state?.side ?? this.led.roleSide(role),
      chosen: role?.id,
      set: (id) => this.led.send({ type: 'setOwnRole', role: id }),
    };
  });

  protected readonly info = computed(() => {
    const vote = this.led.vote();
    const hands = new Set(vote?.hands);
    const next = vote && nextSeat(vote);
    const voters = new Set(this.led.poll()?.voters);
    const words = this.led.words();
    const t = {
      handUp: this.i18n.t('games.led.ledGame.handUp'),
      nextCounted: this.i18n.t('games.led.ledGame.nextCounted'),
      counted: this.i18n.t('games.led.ledGame.counted'),
      voted: this.i18n.t('games.led.ledGame.voted'),
      exiled: this.i18n.t('games.led.ledGame.exiled'),
      travelling: this.i18n.t('games.led.ledGame.travelling'),
    };
    const me = this.store.state()?.you.id;
    const own = this.ownToken();
    const choices = this.choices();
    return (person: Person): SeatInfo => {
      const player = this.led.player(person.id);
      const role = this.led.role(player?.role);
      const alive = player?.alive ?? true;
      const raised = hands.has(person.id);
      const side = player?.side ?? this.led.roleSide(role);
      const known = role && { id: role.id, name: this.i18n.local(role.name), tone: side };
      const token = person.id === me && own ? own : tokenFor(this.store, person, known, choices);
      return {
        lit: alive,
        status: [
          (alive ? words?.alive : words?.dead) ?? '',
          raised ? t.handUp : '',
          next === person.id ? t.nextCounted : '',
          vote && isCounted(vote, person.id) ? t.counted : '',
          voters.has(person.id) ? t.voted : '',
          role && side
            ? this.i18n.t('games.led.ledGame.belongsTo', { side: this.led.sideName(side) })
            : '',
        ],
        badges: [
          ...(raised ? [LucideHand] : voters.has(person.id) ? [LucideCheck] : []),
          ...(next === person.id ? [LucideHourglass] : []),
        ],
        token,
        note: [
          player?.exiled ? t.exiled : player?.traveller ? t.travelling : '',
          ...(player?.markers ?? []).map((marker) => marker.text),
        ]
          .filter(Boolean)
          .join(', '),
        unread: this.store.isLeader() ? this.led.unread(person.id) : 0,
      };
    };
  });

  protected readonly confined = computed(() => {
    if (this.store.isLeader()) return null;
    if (this.led.state()?.phase === 'night') return this.i18n.t('games.led.ledGame.night');
    if (this.led.state()?.nominationsOpen || this.led.vote() || this.led.poll()) {
      return this.i18n.t('games.led.ledGame.vote');
    }
    if (this.led.state()?.talksLocked) return this.i18n.t('games.led.ledGame.locked');
    return null;
  });
}
