import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideCheck, LucideStar } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { AbsentPanel } from '../../room/absent-panel';
import { Board } from '../../room/board';
import { CharacterMenu } from '../../room/character-menu';
import { Circle, SeatInfo } from '../../room/circle';
import { ContactPanel } from '../../room/contact/contact-panel';
import { GalleryPanel } from '../../room/gallery-panel';
import { HostPanel } from '../../room/host-panel';
import { People } from '../../room/people';
import { TokenChoice, tokenFor } from '../../room/role-token';
import { marksFor } from '../../room/seat-markers';
import { Card } from './protocol';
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
    ContactPanel,
    GalleryPanel,
    HostPanel,
    OwnCard,
    PacePicker,
    People,
    PersonPanel,
    Results,
    Rules,
    Settings,
    RoomsMenu,
    TranslatePipe,
    VoiceMenu,
  ],
  providers: [Carriages],
  template: `
    <app-board>
      <app-circle [info]="info()" [choices]="choices()" [(selected)]="selected">
        <app-carriages-center />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner />
      <app-character-menu corner />
      <app-rooms-menu
        left-edge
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
      <app-gallery-panel />
      @if (game.state()?.phase; as phase) {
        @if (phase === 'exchange' && game.leads()) {
          <app-choose-panel />
        }
        @if (!store.inGallery()) {
          <app-person-panel [selected]="selected()" />
        }
        <app-own-card />
      }
      @if (store.isHost()) {
        <app-absent-panel />
      }
      <app-results
        [title]="'games.carriages.carriagesGame.swapped' | translate"
        [results]="swaps()"
      />
      <app-rules
        right-edge
        [title]="'games.carriages.carriagesGame.rulesTitle' | translate"
        [intro]="'games.carriages.carriagesGame.intro' | translate"
        [rules]="rules()"
      />
      <app-contact-panel dock [selected]="selected()" />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarriagesGame {
  protected readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  private readonly i18n = inject(I18n);
  protected readonly selected = signal<string | null>(null);
  protected readonly rules = computed(() => this.i18n.list('games.carriages.carriagesGame.rules'));

  /** The cards there are, as far as their names go. */
  protected readonly choices = computed<TokenChoice[]>(() => {
    const cards: Card[] = [
      { team: 'escort', role: 'courier' },
      { team: 'escort' },
      { team: 'sparks', role: 'igniter' },
      { team: 'sparks' },
      { team: 'nobody' },
    ];
    return cards.map((card) => this.cardChoice(card));
  });

  protected readonly info = computed(() => {
    const state = this.game.state();
    const t = {
      front: this.i18n.t('games.carriages.carriagesGame.front'),
      rear: this.i18n.t('games.carriages.carriagesGame.rear'),
      leads: this.i18n.t('games.carriages.carriagesGame.leads'),
      ready: this.i18n.t('games.carriages.carriagesGame.ready'),
    };
    const leaders = new Set(Object.values(state?.leaders ?? {}));
    const ready = new Set(state?.ready);
    const ended = state?.winner !== undefined;
    const me = this.store.state()?.you.id;
    const choices = this.choices();
    return (person: Person): SeatInfo => {
      const car = state?.cars?.[person.id];
      const card = state?.cards?.[person.id] ?? (person.id === me ? state?.card : undefined);
      const leads = leaders.has(person.id);
      const compartment = car && person.space?.startsWith(`${car}-`);
      return {
        lit: !car || (ended ? car === 'front' : !this.game.car() || this.game.isHere(person.id)),
        status: [
          car ? (car === 'front' ? t.front : t.rear) : '',
          leads ? t.leads : '',
          ready.has(person.id) ? t.ready : '',
        ],
        badges: leads ? [LucideStar] : ready.has(person.id) ? [LucideCheck] : [],
        token: tokenFor(this.store, person, card && this.knownChoice(card), choices),
        markers: marksFor(this.store, person),
        note: compartment ? this.store.spaceName(person.space) : undefined,
      };
    };
  });

  /** A card as a token: courier and igniter by name, the others by team. */
  private cardChoice(card: Card): TokenChoice {
    const named = card.role === 'courier' || card.role === 'igniter';
    return {
      id: named ? `${card.team}.${card.role}` : card.team,
      name: this.game.cardName(card),
      tone: card.team === 'escort' ? 'good' : card.team === 'sparks' ? 'evil' : undefined,
    };
  }

  /** A card you know of as a token, which tells whether you have only seen the team. */
  private knownChoice(card: Card): TokenChoice {
    return { ...this.cardChoice(card), name: this.game.knownName(card) };
  }

  protected readonly relevant = computed(() => {
    const car = this.game.car() ?? '';
    return (id: string) => id === car || id.startsWith(`${car}-`);
  });
  protected readonly confined = computed(() =>
    this.game.state()?.phase === 'exchange'
      ? this.i18n.t('games.carriages.carriagesGame.confined')
      : null,
  );

  protected readonly swaps = computed<Result[]>(() => {
    const names = (ids: string[]) => ids.map((id) => this.store.name(id)).join(', ');
    return (this.game.state()?.swaps ?? []).map((swap) => ({
      title: this.i18n.t('games.carriages.carriagesGame.after', { round: swap.round }),
      lines: [
        this.i18n.t('games.carriages.carriagesGame.toRear', { names: names(swap.front) }),
        this.i18n.t('games.carriages.carriagesGame.toFront', { names: names(swap.rear) }),
      ],
    }));
  });
}
