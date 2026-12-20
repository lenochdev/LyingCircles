import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Council } from './council';

/** The middle of the circle: whose turn it is and what you can do now. */
@Component({
  selector: 'app-council-center',
  imports: [TranslatePipe],
  template: `
    @if (game.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        <h1 class="text-xl font-bold text-balance sm:text-3xl" aria-live="polite">
          {{ title() }}
        </h1>
        <p class="text-sm text-pretty sm:text-base">{{ text() }}</p>
        @if (state.phase === 'vote') {
          <p class="text-lamp text-sm font-semibold sm:text-base">
            {{
              'games.council.center.voted'
                | translate: { voted: state.voters?.length ?? 0, all: game.inCouncil().length }
            }}
          </p>
          @if (votes()) {
            <!-- While your secrets are covered, so is your vote. -->
            <div class="flex gap-2">
              @for (choice of choices(); track choice.on) {
                <button
                  type="button"
                  class="btn"
                  [class.btn-primary]="own() === choice.on"
                  [attr.aria-pressed]="own() === choice.on"
                  (click)="game.send({ type: 'vote', on: choice.on })"
                >
                  {{ choice.text }}
                </button>
              }
            </div>
            @if (store.covered() && state.vote !== undefined) {
              <p class="text-muted text-sm">{{ 'games.council.center.coveredVote' | translate }}</p>
            }
          }
        }
        @if (action(); as action) {
          <button type="button" class="btn btn-primary" (click)="act(action.id)">
            {{ action.text }}
          </button>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CouncilCenter {
  protected readonly store = inject(RoomStore);
  protected readonly game = inject(Council);

  readonly selected = input.required<string | null>();

  private readonly i18n = inject(I18n);
  protected readonly choices = computed(() => [
    { text: this.i18n.t('games.council.center.yes'), on: true },
    { text: this.i18n.t('games.council.center.no'), on: false },
  ]);
  protected readonly votes = computed(() => this.game.inCouncil().includes(this.game.me()));
  protected readonly own = computed(() =>
    this.store.covered() ? undefined : this.game.state()?.vote,
  );

  protected readonly title = computed(() => {
    const state = this.game.state();
    switch (state?.phase) {
      case 'nominate':
        return this.i18n.t(
          this.game.isChair() ? 'games.council.center.yourChair' : 'games.council.center.proposal',
        );
      case 'vote':
        return this.i18n.t('games.council.center.vote');
      case 'discard':
      case 'enact':
        return this.i18n.t('games.council.center.silence');
      case 'veto':
        return this.i18n.t('games.council.center.veto');
      case 'use':
        return this.i18n.t('games.council.center.power');
    }
    if (state?.winner) {
      return this.i18n.t(
        state.winner === 'pilots'
          ? 'games.council.center.pilotsWin'
          : 'games.council.center.smugglersWin',
      );
    }
    return this.i18n.t('games.council.center.waiting');
  });

  protected readonly text = computed(() => {
    const state = this.game.state();
    const chair = this.store.name(state?.chair);
    const office = this.store.name(state?.office);
    const mine = this.game.isChair();
    switch (state?.phase) {
      case 'nominate':
        return mine
          ? this.i18n.t('games.council.center.pickOffice')
          : this.i18n.t('games.council.center.seeksOffice', { chair });
      case 'vote':
        return this.i18n.t('games.council.center.proposes', { chair, office });
      case 'discard':
        return mine
          ? this.i18n.t('games.council.center.discard')
          : this.i18n.t('games.council.center.sifts', { chair });
      case 'enact':
        return this.game.isOffice()
          ? this.i18n.t('games.council.center.enact')
          : this.i18n.t('games.council.center.chooses', { office });
      case 'veto':
        return mine
          ? this.i18n.t('games.council.center.wantsVeto', { office })
          : this.i18n.t('games.council.center.asksVeto', { office, chair });
      case 'use':
        return this.powerText(mine, chair);
    }
    switch (state?.reason) {
      case 'light':
        return this.i18n.t('games.council.center.light');
      case 'fog':
        return this.i18n.t('games.council.center.fog');
      case 'crow':
        return this.i18n.t('games.council.center.crow');
      case 'expelled':
        return this.i18n.t('games.council.center.expelled');
    }
    return this.i18n.t('games.council.center.soon');
  });

  /** What you can do with the person who is selected in the circle. */
  protected readonly action = computed(() => {
    const state = this.game.state();
    const id = this.selected();
    if (!state || !id || !this.game.isChair()) return undefined;
    const name = this.store.name(id);
    if (state.phase === 'nominate') {
      return !this.game.inCouncil().includes(id) || state.barred?.includes(id)
        ? undefined
        : { id, text: this.i18n.t('games.council.center.propose', { name }) };
    }
    if (state.phase !== 'use' || !state.targets?.includes(id)) return undefined;
    switch (state.power) {
      case 'check':
        return { id, text: this.i18n.t('games.council.center.check', { name }) };
      case 'appoint':
        return { id, text: this.i18n.t('games.council.center.appoint', { name }) };
      case 'expel':
        return { id, text: this.i18n.t('games.council.center.expel', { name }) };
    }
    return undefined;
  });

  protected act(target: string): void {
    const type = this.game.state()?.phase === 'use' ? 'use' : 'nominate';
    this.game.send({ type, target });
  }

  private powerText(mine: boolean, chair: string): string {
    switch (this.game.state()?.power) {
      case 'check':
        return mine
          ? this.i18n.t('games.council.center.checkMine')
          : this.i18n.t('games.council.center.checkOther', { chair });
      case 'peek':
        return mine
          ? this.i18n.t('games.council.center.peekMine')
          : this.i18n.t('games.council.center.peekOther', { chair });
      case 'appoint':
        return mine
          ? this.i18n.t('games.council.center.appointMine')
          : this.i18n.t('games.council.center.appointOther', { chair });
    }
    return mine
      ? this.i18n.t('games.council.center.expelMine')
      : this.i18n.t('games.council.center.expelOther', { chair });
  }
}
