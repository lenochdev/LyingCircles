import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideCheck, LucideEllipsis } from '@lucide/angular';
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
import { tally } from '../../room/tally';
import { VoiceMenu } from '../../room/voice-menu';
import { WordspyCenter } from './center';
import { WordspyState } from './protocol';
import { TopicPicker } from './topic-picker';
import { WordCard } from './word-card';

@Component({
  selector: 'app-wordspy-game',
  imports: [
    AbsentPanel,
    Board,
    CharacterMenu,
    Circle,
    CommSettings,
    ContactPanel,
    HostPanel,
    People,
    Results,
    RoomsMenu,
    Rules,
    Settings,
    TopicPicker,
    VoiceMenu,
    WordCard,
    WordspyCenter,
  ],
  template: `
    <app-board>
      <app-circle [info]="info()" [(selected)]="selected">
        <app-wordspy-center [selected]="selected()" />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner />
      <app-character-menu corner />
      <app-rooms-menu corner [spaces]="false" />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-topic-picker />
            <app-comm-settings />
          }
          <app-host-panel foot />
        </app-settings>
      }
      <app-word-card />
      @if (store.isHost()) {
        <app-absent-panel />
      }
      <app-results [results]="results()" />
      <app-rules edge title="So geht Wortspion" [intro]="intro" [rules]="rules" />
      <app-contact-panel dock [selected]="selected()" />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordspyGame {
  protected readonly store = inject(RoomStore);

  protected readonly selected = signal<string | null>(null);
  private readonly state = computed(() => this.store.game<WordspyState>('wordspy'));

  protected readonly intro =
    'Alle bekommen dasselbe geheime Wort, nur die Spione nicht. Sie kennen bloß das Thema und wissen auch nicht, wer sonst noch Spion ist.';
  protected readonly rules = [
    'Reihum sagt jede Person ein einzelnes Wort, das zum geheimen Wort passt. Zu deutlich hilft den Spionen, zu vage macht verdächtig.',
    'Danach beratet ihr und wählt, wer gehen muss. Sobald alle gewählt haben, wird ausgezählt. Bei Gleichstand geht niemand, und es folgt eine neue Runde.',
    'Trifft es einen Spion, darf er aus acht Wörtern raten. Rät er richtig, gewinnen die Spione sofort.',
    'Die Gruppe gewinnt, wenn alle Spione aufgeflogen sind. Die Spione gewinnen, sobald sie mindestens so viele sind wie alle anderen.',
    'Bis 6 Personen gibt es einen Spion, bis 12 zwei, darüber drei.',
  ];

  protected readonly info = computed(() => {
    const state = this.state();
    const voters = new Set(state?.voters);
    const spies = new Set(state?.allSpies);
    return (person: Person): SeatInfo => {
      const out = state?.out[person.id] !== undefined;
      const spy = state?.out[person.id] || spies.has(person.id) || state?.caught === person.id;
      const turn = state?.turn === person.id;
      const voted = voters.has(person.id);
      const ended = state?.winner !== undefined;
      return {
        lit: !out,
        status: [out ? 'raus' : 'dabei', turn ? 'ist dran' : '', voted ? 'hat gewählt' : ''],
        badges: turn ? [LucideEllipsis] : voted ? [LucideCheck] : [],
        label: spy ? 'Spion' : out || ended ? 'kein Spion' : undefined,
        tone: spy ? 'evil' : 'good',
      };
    };
  });

  protected readonly results = computed<Result[]>(() =>
    (this.state()?.results ?? []).map((result) => ({
      title: result.out
        ? `Runde ${result.round}: ${this.store.name(result.out)} fliegt raus`
        : `Runde ${result.round}: Gleichstand`,
      lines: tally(result.votes, (id) => this.store.name(id)),
    })),
  );
}
