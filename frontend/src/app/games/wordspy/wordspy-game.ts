import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideCheck, LucideEllipsis } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { AbsentPanel } from '../../room/absent-panel';
import { Board } from '../../room/board';
import { CharacterMenu } from '../../room/character-menu';
import { Circle, SeatInfo } from '../../room/circle';
import { CommSettings } from '../../room/contact/comm-settings';
import { GalleryPanel } from '../../room/gallery-panel';
import { ContactPanel } from '../../room/contact/contact-panel';
import { HostPanel } from '../../room/host-panel';
import { People } from '../../room/people';
import { TokenChoice, tokenFor } from '../../room/role-token';
import { marksFor } from '../../room/seat-markers';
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
    GalleryPanel,
    HostPanel,
    People,
    Results,
    RoomsMenu,
    Rules,
    Settings,
    TopicPicker,
    TranslatePipe,
    VoiceMenu,
    WordCard,
    WordspyCenter,
  ],
  template: `
    <app-board>
      <app-circle [info]="info()" [choices]="choices()" [(selected)]="selected">
        <app-wordspy-center [selected]="selected()" />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner />
      <app-character-menu corner />
      <app-rooms-menu left-edge [spaces]="false" />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-topic-picker />
            <app-comm-settings />
          }
          <app-host-panel foot />
        </app-settings>
      }
      <app-gallery-panel />
      <app-word-card />
      @if (store.isHost()) {
        <app-absent-panel />
      }
      <app-results [results]="results()" />
      <app-rules
        right-edge
        [title]="'games.wordspy.wordspyGame.rulesTitle' | translate"
        [intro]="'games.wordspy.wordspyGame.intro' | translate"
        [rules]="rules()"
      />
      <app-contact-panel dock [selected]="selected()" />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordspyGame {
  protected readonly store = inject(RoomStore);

  private readonly i18n = inject(I18n);
  protected readonly selected = signal<string | null>(null);
  private readonly state = computed(() => this.store.game<WordspyState>('wordspy'));
  protected readonly rules = computed(() => this.i18n.list('games.wordspy.wordspyGame.rules'));

  protected readonly choices = computed<TokenChoice[]>(() => [
    { id: 'spy', name: this.i18n.t('games.wordspy.wordspyGame.spy'), tone: 'evil' },
    { id: 'group', name: this.i18n.t('games.wordspy.wordspyGame.knowsWord'), tone: 'good' },
  ]);

  protected readonly info = computed(() => {
    const state = this.state();
    const t = {
      out: this.i18n.t('games.wordspy.wordspyGame.out'),
      in: this.i18n.t('games.wordspy.wordspyGame.in'),
      turn: this.i18n.t('games.wordspy.wordspyGame.turn'),
      voted: this.i18n.t('games.wordspy.wordspyGame.voted'),
    };
    const [spyToken, groupToken] = this.choices();
    const me = this.store.state()?.you.id;
    const running = this.store.state()?.stage === 'running';
    const voters = new Set(state?.voters);
    const spies = new Set(state?.allSpies);
    return (person: Person): SeatInfo => {
      const out = state?.out[person.id] !== undefined;
      const spy = state?.out[person.id] || spies.has(person.id) || state?.caught === person.id;
      const turn = state?.turn === person.id;
      const voted = voters.has(person.id);
      const ended = state?.winner !== undefined;
      // Your own role you know from the start, that of others once it is out.
      const own = person.id === me && (state?.spy || state?.word !== undefined);
      const group = out || ended || (running && this.store.seesAll()) || (own && !state?.spy);
      const known = spy || (own && state?.spy) ? spyToken : group ? groupToken : undefined;
      return {
        lit: !out,
        status: [out ? t.out : t.in, turn ? t.turn : '', voted ? t.voted : ''],
        badges: turn ? [LucideEllipsis] : voted ? [LucideCheck] : [],
        token: tokenFor(this.store, person, known, this.choices()),
        markers: marksFor(this.store, person),
      };
    };
  });

  protected readonly results = computed<Result[]>(() => {
    return (this.state()?.results ?? []).map((result) => ({
      title: result.out
        ? this.i18n.t('games.wordspy.wordspyGame.voteOut', {
            round: result.round,
            name: this.store.name(result.out),
          })
        : this.i18n.t('games.wordspy.wordspyGame.tie', { round: result.round }),
      lines: tally(result.votes, (id) => this.store.name(id), this.i18n),
    }));
  });
}
