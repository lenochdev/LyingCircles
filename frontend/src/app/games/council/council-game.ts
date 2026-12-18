import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideAnchor, LucideCheck, LucideFlag } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { AbsentPanel } from '../../room/absent-panel';
import { Board } from '../../room/board';
import { CharacterMenu } from '../../room/character-menu';
import { Circle, SeatInfo } from '../../room/circle';
import { CommSettings } from '../../room/contact/comm-settings';
import { ContactPanel } from '../../room/contact/contact-panel';
import { GalleryPanel } from '../../room/gallery-panel';
import { HostPanel } from '../../room/host-panel';
import { People } from '../../room/people';
import { TokenChoice, tokenFor } from '../../room/role-token';
import { marksFor } from '../../room/seat-markers';
import { Result, Results } from '../../room/results';
import { RoomsMenu } from '../../room/rooms-menu';
import { Rules } from '../../room/rules';
import { Settings } from '../../room/settings';
import { VoiceMenu } from '../../room/voice-menu';
import { CouncilCenter } from './center';
import { Council } from './council';
import { DecreeBoard } from './decree-board';
import { Hand } from './hand';
import { Faction, Role, Turn } from './protocol';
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
    GalleryPanel,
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
    TranslatePipe,
    VoiceMenu,
  ],
  providers: [Council],
  template: `
    <app-board>
      <app-circle [info]="info()" [choices]="choices()" [(selected)]="selected">
        <app-council-center [selected]="selected()" />
      </app-circle>
      <app-people corner [info]="info()" [(selected)]="selected" />
      <app-voice-menu corner />
      <app-character-menu corner />
      <app-rooms-menu left-edge [spaces]="false" />
      @if (store.isHost()) {
        <app-settings corner>
          @if (store.state()?.stage === 'lobby') {
            <app-comm-settings />
          }
          <app-host-panel foot />
        </app-settings>
      }
      <app-gallery-panel />
      @if (store.state()?.stage !== 'lobby') {
        <app-hand />
        <app-decree-board />
        <app-council-role />
      }
      @if (store.isHost()) {
        <app-absent-panel />
      }
      <app-results [title]="'games.council.councilGame.log' | translate" [results]="turns()" />
      <app-rules
        right-edge
        [title]="'games.council.councilGame.rulesTitle' | translate"
        [intro]="'games.council.councilGame.intro' | translate"
        [rules]="rules()"
      />
      <app-contact-panel dock [selected]="selected()" />
    </app-board>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CouncilGame {
  protected readonly store = inject(RoomStore);
  private readonly game = inject(Council);

  private readonly i18n = inject(I18n);
  protected readonly selected = signal<string | null>(null);
  protected readonly rules = computed(() => this.i18n.list('games.council.councilGame.rules'));

  protected readonly choices = computed<TokenChoice[]>(() =>
    (['pilot', 'smuggler', 'crow'] as const).map((id) => ({
      id,
      name: this.game.roleName(id),
      tone: id === 'pilot' ? 'good' : 'evil',
    })),
  );

  protected readonly info = computed(() => {
    const state = this.game.state();
    const t = {
      yes: this.i18n.t('games.council.councilGame.yes'),
      no: this.i18n.t('games.council.councilGame.no'),
      expelled: this.i18n.t('games.council.councilGame.expelled'),
      inCouncil: this.i18n.t('games.council.councilGame.inCouncil'),
      chair: this.i18n.t('games.council.councilGame.chair'),
      proposed: this.i18n.t('games.council.councilGame.proposed'),
      office: this.i18n.t('games.council.councilGame.office'),
      voted: this.i18n.t('games.council.councilGame.voted'),
    };
    const choices = this.choices();
    const faction = (id: Faction): TokenChoice => ({
      id,
      name: this.game.factionName(id),
      tone: id === 'pilots' ? 'good' : 'evil',
    });
    const voters = new Set(state?.voters);
    // The last result stays visible until people vote again.
    const last = state?.phase === 'vote' ? undefined : state?.turns?.at(-1);
    return (person: Person): SeatInfo => {
      const { id } = person;
      const out = state?.out?.includes(id) ?? false;
      const chair = state?.chair === id;
      const office = state?.office === id;
      const voted = voters.has(id);
      const role: Role | undefined =
        state?.known?.[id] ?? (id === this.game.me() ? state?.role : undefined);
      const checked = state?.checked?.[id];
      const known = role
        ? choices.find((choice) => choice.id === role)
        : checked && faction(checked);
      const vote = last?.yes.includes(id) ? t.yes : last?.no.includes(id) ? t.no : undefined;
      return {
        lit: !out,
        status: [
          out ? t.expelled : t.inCouncil,
          chair ? t.chair : '',
          office ? (state?.phase === 'vote' ? t.proposed : t.office) : '',
          voted ? t.voted : '',
        ],
        badges: [
          ...(chair ? [LucideFlag] : []),
          ...(office ? [LucideAnchor] : []),
          ...(voted ? [LucideCheck] : []),
        ],
        token: tokenFor(this.store, person, known, choices),
        markers: marksFor(this.store, person),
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
          this.i18n.t('games.council.councilGame.officers', {
            chair: this.store.name(turn.chair),
            office: this.store.name(turn.office),
          }),
          this.i18n.t('games.council.councilGame.yesVotes', { names: this.list(turn.yes) }),
          this.i18n.t('games.council.councilGame.noVotes', { names: this.list(turn.no) }),
          ...this.power(turn),
        ],
      }))
      .reverse(),
  );

  private outcome(turn: Turn): string {
    const decree = turn.decree && this.game.decreeName(turn.decree);
    if (turn.forced)
      return this.i18n.t('games.council.councilGame.forced', { decree: decree ?? '' });
    if (turn.vetoed) return this.i18n.t('games.council.councilGame.vetoed');
    if (!turn.passed) return this.i18n.t('games.council.councilGame.refused');
    return decree
      ? this.i18n.t('games.council.councilGame.decree', { decree })
      : this.i18n.t('games.council.councilGame.elected');
  }

  private power(turn: Turn): string[] {
    const name = turn.target && this.store.name(turn.target);
    switch (turn.power) {
      case 'peek':
        return [this.i18n.t('games.council.councilGame.peeked')];
      case 'check':
        return name ? [this.i18n.t('games.council.councilGame.checked', { name })] : [];
      case 'appoint':
        return name ? [this.i18n.t('games.council.councilGame.appointed', { name })] : [];
      case 'expel':
        return name ? [this.i18n.t('games.council.councilGame.expelledName', { name })] : [];
    }
    return [];
  }

  private list(ids: string[]): string {
    return (
      ids.map((id) => this.store.name(id)).join(', ') ||
      this.i18n.t('games.council.councilGame.nobody')
    );
  }
}
