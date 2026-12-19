import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Clock } from '../../room/clock';
import { Carriages } from './carriages';

/** The middle of the circle: where you are, the clock and the result. */
@Component({
  selector: 'app-carriages-center',
  imports: [Clock, TranslatePipe],
  template: `
    @if (game.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        @if (state.phase) {
          <p class="text-muted text-sm">
            {{
              'games.carriages.center.round'
                | translate: { round: state.round, rounds: state.rounds }
            }}
          </p>
        }
        <h1 class="text-xl font-bold text-balance sm:text-3xl" aria-live="polite">
          {{ title() }}
        </h1>
        @if (state.phase) {
          @for (tick of [clockKey()]; track tick) {
            <app-clock class="text-2xl font-semibold sm:text-4xl" [left]="state.left ?? 0" />
          }
        }
        <p class="text-muted text-sm text-pretty sm:text-base">{{ hint() }}</p>
        @if (state.phase === 'talk' && !store.inGallery()) {
          <button type="button" class="btn" [attr.aria-pressed]="ready()" (click)="toggleReady()">
            {{
              (ready() ? 'games.carriages.center.notReady' : 'games.carriages.center.ready')
                | translate
            }}
          </button>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarriagesCenter {
  protected readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  private readonly i18n = inject(I18n);
  protected readonly clockKey = computed(() => {
    const state = this.game.state();
    return `${state?.round ?? 0}-${state?.phase ?? ''}`;
  });
  protected readonly ready = computed(
    () => this.game.state()?.ready?.includes(this.game.me()) ?? false,
  );

  protected readonly title = computed(() => {
    const state = this.game.state();
    if (state?.phase === 'exchange') return this.i18n.t('games.carriages.center.exchange');
    if (state?.phase) {
      const car = this.game.car();
      return car ? this.game.carName(car) : this.i18n.t('server.carriages.platform');
    }
    if (state?.winner === 'escort') return this.i18n.t('games.carriages.center.escortWins');
    if (state?.winner === 'sparks') return this.i18n.t('games.carriages.center.sparksWin');
    return this.i18n.t('games.carriages.center.waiting');
  });

  protected readonly hint = computed(() => {
    const state = this.game.state();
    switch (state?.phase) {
      case 'talk': {
        const leader = this.game.leader();
        const who = !this.game.car()
          ? ''
          : leader
            ? this.i18n.t('games.carriages.center.leader', { name: this.store.name(leader) })
            : this.i18n.t('games.carriages.center.noLeader');
        return this.i18n
          .t('games.carriages.center.readyCount', {
            who,
            ready: state.ready?.length ?? 0,
            all: this.store.players().length,
          })
          .trim();
      }
      case 'exchange': {
        const waiting = this.store.state()?.waiting ?? [];
        if (waiting.includes(this.game.me()))
          return this.i18n.t('games.carriages.center.youChoose');
        const and = ` ${this.i18n.t('games.carriages.center.and')} `;
        const names = waiting.map((id) => this.store.name(id)).join(and);
        return this.i18n.t('games.carriages.center.choosing', { names });
      }
    }
    if (!state?.winner) return this.i18n.t('games.carriages.center.soon');
    const together = this.i18n.t(
      state.winner === 'sparks'
        ? 'games.carriages.center.together'
        : 'games.carriages.center.apart',
    );
    return state.stowaway
      ? `${together} ${this.i18n.t('games.carriages.center.stowaway')}`
      : together;
  });

  protected toggleReady(): void {
    this.game.send({ type: 'ready', on: !this.ready() });
  }
}
