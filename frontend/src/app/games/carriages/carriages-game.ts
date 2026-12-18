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
        edge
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
    const covered = !ended && this.store.covered();
    return (person: Person): SeatInfo => {
      const car = state?.cars?.[person.id];
      const card = covered ? undefined : state?.cards?.[person.id];
      const leads = leaders.has(person.id);
      const compartment = car && person.space?.startsWith(`${car}-`);
      return {
        lit: !car || (ended ? car === 'front' : this.game.isHere(person.id)),
        status: [
          car ? (car === 'front' ? t.front : t.rear) : '',
          leads ? t.leads : '',
          ready.has(person.id) ? t.ready : '',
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
