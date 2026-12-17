import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideCheck, LucideStar } from '@lucide/angular';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { AbsentPanel } from '../../room/absent-panel';
import { Board } from '../../room/board';
import { CharacterMenu } from '../../room/character-menu';
import { Circle, SeatInfo } from '../../room/circle';
import { HostPanel } from '../../room/host-panel';
import { People } from '../../room/people';
import { Result, Results } from '../../room/results';
import { Rules } from '../../room/rules';
import { Settings } from '../../room/settings';
import { RoomsMenu } from '../../room/rooms-menu';
import { VoiceMenu } from '../../room/voice-menu';
import { Carriages } from './carriages';
import { CarriagesCenter } from './center';
import { ChoosePanel } from './choose-panel';
import { OwnCard } from './own-card';
import { PacePicker } from './pace-picker';
import { PersonPanel } from './person-panel';

@Component({
  selector: 'app-carriages-game',
  imports: [
    AbsentPanel,
    Board,
    CarriagesCenter,
    ChoosePanel,
    CharacterMenu,
    Circle,
    HostPanel,
    OwnCard,
    PacePicker,
    People,
    PersonPanel,
    Results,
    Rules,
    Settings,
    RoomsMenu,
    VoiceMenu,
  ],
  providers: [Carriages],
  template: `
    <app-board>
      <app-circle [info]="info()" [(selected)]="selected">
        <app-carriages-center />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner />
      <app-character-menu corner />
      <app-rooms-menu
        corner
        [spaces]="!!game.state()?.phase"
        [relevant]="relevant()"
        [confined]="confined()"
      />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-pace-picker />
          }
          <app-host-panel foot />
        </app-settings>
      }
      @if (game.state()?.phase; as phase) {
        @if (phase === 'exchange' && game.leads()) {
          <app-choose-panel />
        }
        <app-person-panel [selected]="selected()" />
        <app-own-card />
      }
      @if (store.isHost()) {
        <app-absent-panel />
      }
      <app-results title="Umgestiegen" [results]="swaps()" />
      <app-rules edge title="So geht Zwei Waggons" [intro]="intro" [rules]="rules" />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarriagesGame {
  protected readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  protected readonly selected = signal<string | null>(null);

  protected readonly intro =
    'Im Nachtzug reist eine Kurierin, und ein Zündler ist ihr auf der Spur. Das Geleit gewinnt, wenn die beiden am Ende in verschiedenen Waggons sitzen. Die Funken gewinnen, wenn sie im selben sitzen.';
  protected readonly rules = [
    'Ihr hört nur, wer in eurem Waggon ist. Für Gespräche zu zweit gibt es Abteile mit Schloss.',
    'Eine Karte zeigt ihr euch, indem ihr jemanden im Kreis auswählt. Gezeigte Karten sind immer echt. Was ihr nur sagt, muss nicht stimmen.',
    'Jeder Waggon wählt eine Leitung. Es führt, wer gerade die meisten Stimmen hat, und das kann sich jederzeit ändern.',
    'Läuft die Uhr ab oder sind alle bereit, bestimmt jede Waggonleitung, wer umsteigt. Sie selbst bleibt.',
    'Bei ungerader Zahl fährt ein Blinder Passagier mit. Er gewinnt zusätzlich, wenn er am Ende bei der Kurierin sitzt.',
    'Bis 10 Personen spielt ihr drei Runden, darüber vier. Die Runden werden immer kürzer.',
  ];

  protected readonly info = computed(() => {
    const state = this.game.state();
    const leaders = new Set(Object.values(state?.leaders ?? {}));
    const ready = new Set(state?.ready);
    const ended = state?.winner !== undefined;
    const covered = !ended && this.store.covered();
    return (person: Person): SeatInfo => {
      const car = state?.cars?.[person.id];
      const card = covered ? undefined : state?.cards?.[person.id];
      const leads = leaders.has(person.id);
      const compartment = car && person.space?.startsWith(`${car}-`);
      return {
        lit: !car || (ended ? car === 'front' : this.game.isHere(person.id)),
        status: [
          car ? (car === 'front' ? 'vorderer Waggon' : 'hinterer Waggon') : '',
          leads ? 'leitet den Waggon' : '',
          ready.has(person.id) ? 'bereit' : '',
        ],
        badges: leads ? [LucideStar] : ready.has(person.id) ? [LucideCheck] : [],
        label: card && this.game.cardName(card),
        tone: card?.team === 'sparks' ? 'evil' : card?.team === 'escort' ? 'good' : undefined,
        note: compartment ? this.store.spaceName(person.space) : undefined,
      };
    };
  });

  protected readonly relevant = computed(() => {
    const car = this.game.car() ?? '';
    return (id: string) => id === car || id.startsWith(`${car}-`);
  });
  protected readonly confined = computed(() =>
    this.game.state()?.phase === 'exchange' ? 'Beim Umsteigen bleiben alle zusammen.' : null,
  );

  protected readonly swaps = computed<Result[]>(() => {
    const names = (ids: string[]) => ids.map((id) => this.store.name(id)).join(', ');
    return (this.game.state()?.swaps ?? []).map((swap) => ({
      title: `Nach Runde ${swap.round}`,
      lines: [`Nach hinten: ${names(swap.front)}`, `Nach vorn: ${names(swap.rear)}`],
    }));
  });
}
