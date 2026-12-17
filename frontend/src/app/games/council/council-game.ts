import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideAnchor, LucideCheck, LucideFlag } from '@lucide/angular';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { AbsentPanel } from '../../room/absent-panel';
import { Board } from '../../room/board';
import { CharacterMenu } from '../../room/character-menu';
import { Circle, SeatInfo } from '../../room/circle';
import { CommSettings } from '../../room/contact/comm-settings';
import { ContactPanel } from '../../room/contact/contact-panel';
import { HostPanel } from '../../room/host-panel';
import { People } from '../../room/people';
import { Result, Results } from '../../room/results';
import { RoomsMenu } from '../../room/rooms-menu';
import { Rules } from '../../room/rules';
import { Settings } from '../../room/settings';
import { VoiceMenu } from '../../room/voice-menu';
import { CouncilCenter } from './center';
import { Council, DECREES, FACTIONS, ROLES } from './council';
import { DecreeBoard } from './decree-board';
import { Hand } from './hand';
import { Turn } from './protocol';
import { RoleCard } from './role-card';

@Component({
  selector: 'app-council-game',
  imports: [
    AbsentPanel,
    Board,
    CharacterMenu,
    Circle,
    CommSettings,
    ContactPanel,
    CouncilCenter,
    DecreeBoard,
    Hand,
    HostPanel,
    People,
    Results,
    RoleCard,
    RoomsMenu,
    Rules,
    Settings,
    VoiceMenu,
  ],
  providers: [Council],
  template: `
    <app-board>
      <app-circle [info]="info()" [(selected)]="selected">
        <app-council-center [selected]="selected()" />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner />
      <app-character-menu corner />
      <app-rooms-menu corner [spaces]="false" />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-comm-settings />
          }
          <app-host-panel foot />
        </app-settings>
      }
      @if (store.state()?.stage !== 'lobby') {
        <app-hand />
        <app-decree-board />
        <app-council-role />
      }
      @if (store.isHost()) {
        <app-absent-panel />
      }
      <app-results title="Protokoll" [results]="turns()" />
      <app-rules edge title="So geht der Hafenrat" [intro]="intro" [rules]="rules" />
      <app-contact-panel dock [selected]="selected()" />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CouncilGame {
  protected readonly store = inject(RoomStore);
  private readonly game = inject(Council);

  protected readonly selected = signal<string | null>(null);

  protected readonly intro =
    'Der Rat der Hafenstadt beschließt Erlasse. Die Lotsen wollen Licht an der Küste, die Schmuggler wollen Nebel. Die Schmuggler sind in der Minderheit, aber sie kennen einander. Angeführt werden sie von der Nebelkrähe.';
  protected readonly rules = [
    'Der Vorsitz wandert reihum. Wer ihn hat, schlägt jemanden fürs Hafenamt vor, und alle stimmen gleichzeitig ab. Es braucht mehr Ja als Nein.',
    'Nach der Wahl zieht der Vorsitz drei Erlasse und legt einen verdeckt weg. Das Hafenamt wählt aus den übrigen zwei. Solange schweigen beide. Danach dürft ihr erzählen, was ihr wollt, auch Falsches.',
    'Wer zuletzt gewählt wurde, kann nicht gleich wieder ins Hafenamt. Sind nur noch fünf im Rat, gilt das bloß für das letzte Hafenamt.',
    'Scheitern drei Vorschläge nacheinander, tritt der oberste Erlass vom Stapel in Kraft. Er bringt kein Sonderrecht, und danach sind alle wieder wählbar.',
    'Im Stapel liegen 6 Erlasse für Licht und 11 für Nebel. Manche Nebel-Erlasse bringen dem Vorsitz ein Sonderrecht.',
    'Nach fünf Nebel-Erlassen kann das Hafenamt ein Veto vorschlagen. Stimmt der Vorsitz zu, fallen beide Erlasse weg, und der Vorschlag gilt als gescheitert.',
    'Die Lotsen gewinnen mit fünf Licht-Erlassen oder wenn die Nebelkrähe aus dem Rat ausgeschlossen wird.',
    'Die Schmuggler gewinnen mit sechs Nebel-Erlassen oder wenn die Nebelkrähe nach drei Nebel-Erlassen ins Hafenamt gewählt wird.',
    'Zu fünft und sechst kennt die Nebelkrähe ihre Leute. In größeren Runden kennen nur die anderen Schmuggler sie.',
  ];

  protected readonly info = computed(() => {
    const state = this.game.state();
    const voters = new Set(state?.voters);
    // The last result stays visible until people vote again.
    const last = state?.phase === 'vote' ? undefined : state?.turns?.at(-1);
    const covered = state?.phase !== undefined && this.store.covered();
    return (person: Person): SeatInfo => {
      const { id } = person;
      const out = state?.out?.includes(id) ?? false;
      const chair = state?.chair === id;
      const office = state?.office === id;
      const voted = voters.has(id);
      const role = state?.known?.[id] ?? (state?.winner && id === this.game.me() && state.role);
      const faction = state?.checked?.[id];
      const evil = role ? role !== 'pilot' : faction === 'smugglers';
      const vote = last?.yes.includes(id) ? 'Ja' : last?.no.includes(id) ? 'Nein' : undefined;
      return {
        lit: !out,
        status: [
          out ? 'ausgeschlossen' : 'im Rat',
          chair ? 'hat den Vorsitz' : '',
          office ? (state?.phase === 'vote' ? 'fürs Hafenamt vorgeschlagen' : 'im Hafenamt') : '',
          voted ? 'hat abgestimmt' : '',
        ],
        badges: [
          ...(chair ? [LucideFlag] : []),
          ...(office ? [LucideAnchor] : []),
          ...(voted ? [LucideCheck] : []),
        ],
        label: covered ? undefined : role ? ROLES[role] : faction && FACTIONS[faction],
        tone: evil ? 'evil' : 'good',
        note: vote,
      };
    };
  });

  /** The newest comes first, because the list gets long. */
  protected readonly turns = computed<Result[]>(() =>
    (this.game.state()?.turns ?? [])
      .map((turn, i) => ({
        title: `${i + 1}. ${this.outcome(turn)}`,
        lines: [
          `Vorsitz: ${this.store.name(turn.chair)}, Hafenamt: ${this.store.name(turn.office)}`,
          `Ja: ${this.names(turn.yes)}`,
          `Nein: ${this.names(turn.no)}`,
          ...this.power(turn),
        ],
      }))
      .reverse(),
  );

  private outcome(turn: Turn): string {
    const decree = turn.decree && DECREES[turn.decree];
    if (turn.forced) return `Gescheitert, der Stapel bringt ${decree}`;
    if (turn.vetoed) return 'Veto, kein Erlass';
    if (!turn.passed) return 'Abgelehnt';
    return decree ? `Erlass: ${decree}` : 'Gewählt';
  }

  private power(turn: Turn): string[] {
    const name = turn.target && this.store.name(turn.target);
    switch (turn.power) {
      case 'peek':
        return ['Der Vorsitz hat die nächsten drei Erlasse gesehen.'];
      case 'check':
        return name ? [`Der Vorsitz hat ${name} überprüft.`] : [];
      case 'appoint':
        return name ? [`Der nächste Vorsitz ging an ${name}.`] : [];
      case 'expel':
        return name ? [`${name} wurde ausgeschlossen.`] : [];
    }
    return [];
  }

  private names(ids: string[]): string {
    return ids.map((id) => this.store.name(id)).join(', ') || 'niemand';
  }
}
