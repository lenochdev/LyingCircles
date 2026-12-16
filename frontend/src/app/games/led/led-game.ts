import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { Board } from '../../room/board';
import { Circle, SeatInfo } from '../../room/circle';
import { ChatReader } from '../../room/contact/chat-reader';
import { CommSettings } from '../../room/contact/comm-settings';
import { ContactPanel } from '../../room/contact/contact-panel';
import { TalkButton } from '../../room/contact/talk-button';
import { Lobby } from '../../room/lobby/lobby';
import { Spaces } from '../../room/spaces';
import { VoiceBar } from '../../room/voice-bar';
import { Catalog } from './catalog';
import { Center } from './center';
import { Controls } from './controls';
import { DayLog } from './day-log';
import { Led } from './led';
import { NightList } from './night-list';
import { Notes } from './notes';
import { PersonEditor } from './person-editor';
import { QuestionCard } from './question-card';
import { RoleBook } from './role-book';
import { RoleCard } from './role-card';
import { RoleSetup } from './role-setup';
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
    ChatReader,
    Circle,
    CommSettings,
    ContactPanel,
    Controls,
    DayLog,
    Lobby,
    NightList,
    Notes,
    PersonEditor,
    QuestionCard,
    RoleBook,
    RoleCard,
    RoleSetup,
    Spaces,
    TableInfo,
    TalkButton,
    Thread,
    Toolbox,
    VoiceBar,
  ],
  providers: [Catalog, Led],
  template: `
    <app-board>
      <app-circle [info]="info()" [(selected)]="selected">
        <app-led-center [selected]="selected()" />
      </app-circle>
      <app-voice-bar [place]="led.spaceName(store.state()?.you?.space)" />
      @if (store.isLeader()) {
        @if (store.state()?.stage === 'lobby') {
          <app-lobby />
          <app-comm-settings />
          <app-role-setup />
        } @else {
          <app-controls (picked)="selected.set($event)" />
        }
        <app-question-card />
        @if (selectedPlayer(); as person) {
          <app-person-editor [person]="person" (closed)="selected.set(null)" />
        }
        @if (led.state()?.phase === 'night') {
          <app-night-list (picked)="selected.set($event)" />
        }
        <app-chat-reader />
        @if (store.state()?.stage !== 'ended') {
          <app-toolbox />
        }
        @if (led.running()) {
          <app-comm-settings />
        }
      } @else {
        <app-question-card />
        <app-role-card />
        <app-notes />
        <app-contact-panel [(selected)]="selected" />
        <section class="panel" aria-labelledby="thread-title">
          <h2 id="thread-title" class="panel-title">
            Spielleitung
            @if (led.unread(store.state()?.you?.id ?? ''); as unread) {
              <span class="bg-lamp text-night ml-1 rounded-full px-2 text-sm"
                >{{ unread }} neu</span
              >
            }
          </h2>
          <app-thread />
          @for (leader of store.leaders(); track leader.id) {
            <app-talk-button class="mt-3" [person]="leader" />
          }
        </section>
      }
      <app-table-info />
      <app-spaces [confined]="confined()" />
      <app-day-log />
      <app-role-book />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LedGame {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  protected readonly selected = signal<string | null>(null);
  protected readonly selectedPlayer = computed(() => this.led.player(this.selected() ?? undefined));

  protected readonly info = computed(() => {
    const vote = this.led.vote();
    const hands = new Set(vote?.hands);
    const next = vote && nextSeat(vote);
    const voters = new Set(this.led.poll()?.voters);
    const words = this.led.set()?.words;
    return (person: Person): SeatInfo => {
      const player = this.led.player(person.id);
      const role = this.led.role(player?.role);
      const alive = player?.alive ?? true;
      const raised = hands.has(person.id);
      const side = player?.side ?? this.led.roleSide(role);
      const badge = [
        raised ? '✋' : voters.has(person.id) ? '✓' : '',
        next === person.id ? '⏳' : '',
      ].join('');
      return {
        lit: alive,
        status: [
          (alive ? words?.alive : words?.dead) ?? '',
          raised ? 'Hand gehoben' : '',
          next === person.id ? 'wird als Nächstes gezählt' : '',
          vote && isCounted(vote, person.id) ? 'schon gezählt' : '',
          voters.has(person.id) ? 'hat gewählt' : '',
          role && side ? `gehört zu: ${this.led.sideName(side)}` : '',
        ],
        badge: badge || undefined,
        label: role?.name,
        tone: role && side,
        note: [
          player?.exiled ? 'im Exil' : player?.traveller ? 'auf Reisen' : '',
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
    if (this.led.state()?.phase === 'night') {
      return 'Nachts bleibst du für dich, bis dich die Spielleitung besucht.';
    }
    if (this.led.state()?.nominationsOpen || this.led.vote() || this.led.poll()) {
      return 'Während der Abstimmung bleiben alle zusammen.';
    }
    if (this.led.state()?.talksLocked) {
      return 'Die Spielleitung hält gerade alle zusammen.';
    }
    return null;
  });
}
