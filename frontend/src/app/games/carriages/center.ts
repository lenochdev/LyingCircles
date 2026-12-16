import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Clock } from '../../room/clock';
import { Carriages } from './carriages';

/** The middle of the circle: where you are, the clock and the result. */
@Component({
  selector: 'app-carriages-center',
  imports: [Clock],
  template: `
    @if (game.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        @if (state.phase) {
          <p class="text-muted text-sm">Runde {{ state.round }} von {{ state.rounds }}</p>
        }
        <h1 class="text-xl font-bold text-balance sm:text-3xl" aria-live="polite">
          {{ title() }}
        </h1>
        @if (state.phase) {
          <app-clock class="text-2xl font-semibold sm:text-4xl" [left]="state.left ?? 0" />
        }
        <p class="text-muted text-sm text-pretty sm:text-base">{{ hint() }}</p>
        @if (state.phase === 'talk') {
          <button type="button" class="btn" [attr.aria-pressed]="ready()" (click)="toggleReady()">
            {{ ready() ? 'Doch nicht bereit' : 'Bereit zum Umsteigen' }}
          </button>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarriagesCenter {
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  protected readonly ready = computed(
    () => this.game.state()?.ready?.includes(this.game.me()) ?? false,
  );

  protected readonly title = computed(() => {
    const state = this.game.state();
    if (state?.phase === 'exchange') return 'Umsteigen';
    if (state?.phase) return this.game.car() === 'front' ? 'Vorderer Waggon' : 'Hinterer Waggon';
    if (state?.winner === 'escort') return 'Das Geleit gewinnt';
    if (state?.winner === 'sparks') return 'Die Funken gewinnen';
    return 'Warteraum';
  });

  protected readonly hint = computed(() => {
    const state = this.game.state();
    switch (state?.phase) {
      case 'talk': {
        const leader = this.game.leader();
        const who = leader ? `Leitung: ${this.store.name(leader)}.` : 'Noch ohne Leitung.';
        return `${who} Bereit: ${state.ready?.length ?? 0} von ${this.store.players().length}`;
      }
      case 'exchange': {
        const waiting = this.store.state()?.waiting ?? [];
        if (waiting.includes(this.game.me())) return 'Du bestimmst, wer geht.';
        return `Es wird gewählt: ${waiting.map((id) => this.store.name(id)).join(' und ')}`;
      }
    }
    if (!state?.winner) return 'Gleich geht es los: Zwei Waggons';
    const together =
      state.winner === 'sparks'
        ? 'Kurierin und Zündler saßen im selben Waggon.'
        : 'Kurierin und Zündler saßen getrennt.';
    return state.stowaway ? `${together} Auch der Blinde Passagier gewinnt.` : together;
  });

  protected toggleReady(): void {
    this.game.send({ type: 'ready', on: !this.ready() });
  }
}
