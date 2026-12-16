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
import { Center } from './center';
import { Controls } from './controls';
import { DayLog } from './day-log';
import { Led } from './led';
import { NightList } from './night-list';
import { PersonEditor } from './person-editor';
import { RoleBook } from './role-book';
import { RoleCard } from './role-card';
import { RoleSetup } from './role-setup';
import { Thread } from './thread';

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
    PersonEditor,
    RoleBook,
    RoleCard,
    RoleSetup,
    Spaces,
    TalkButton,
    Thread,
    VoiceBar,
  ],
  providers: [Led],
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
          <app-controls />
        }
        @if (selectedPlayer(); as person) {
          <app-person-editor [person]="person" (closed)="selected.set(null)" />
        }
        @if (led.state()?.phase === 'night') {
          <app-night-list (picked)="selected.set($event)" />
        }
        <app-chat-reader />
        @if (led.running()) {
          <app-comm-settings />
        }
      } @else {
        <app-role-card />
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
    const hands = new Set(this.led.vote()?.hands);
    const voters = new Set(this.led.poll()?.voters);
    const words = this.led.set()?.words;
    return (person: Person): SeatInfo => {
      const player = this.led.player(person.id);
      const role = this.led.role(player?.role);
      const alive = player?.alive ?? true;
      const raised = hands.has(person.id);
      return {
        lit: alive,
        status: [
          (alive ? words?.alive : words?.dead) ?? '',
          raised ? 'Hand gehoben' : '',
          voters.has(person.id) ? 'hat gewählt' : '',
        ],
        badge: raised ? '✋' : voters.has(person.id) ? '✓' : undefined,
        label: role?.name,
        tone: role && (this.led.isEvil(role) ? 'evil' : 'good'),
        note: player?.markers?.map((marker) => marker.text).join(', '),
        unread: this.store.isLeader() ? this.led.unread(person.id) : 0,
      };
    };
  });

  protected readonly confined = computed(() => {
    if (this.store.isLeader()) return null;
    if (this.led.state()?.phase === 'night') {
      return 'Nachts bleibst du für dich, bis dich die Spielleitung besucht.';
    }
    if (this.led.state()?.nominationsOpen || this.led.poll()) {
      return 'Während der Abstimmung bleiben alle zusammen.';
    }
    return null;
  });
}
