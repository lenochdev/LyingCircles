import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Council } from './council';

/** The middle of the circle: whose turn it is and what you can do now. */
@Component({
  selector: 'app-council-center',
  template: `
    @if (game.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        <h1 class="text-xl font-bold text-balance sm:text-3xl" aria-live="polite">
          {{ title() }}
        </h1>
        <p class="text-sm text-pretty sm:text-base">{{ text() }}</p>
        @if (state.phase === 'vote') {
          <p class="text-lamp text-sm font-semibold sm:text-base">
            {{ state.voters?.length ?? 0 }} von {{ game.inCouncil().length }} haben abgestimmt
          </p>
          @if (votes()) {
            <div class="flex gap-2">
              @for (choice of choices; track choice.text) {
                <button
                  type="button"
                  class="btn"
                  [class.btn-primary]="state.vote === choice.on"
                  [attr.aria-pressed]="state.vote === choice.on"
                  (click)="game.send({ type: 'vote', on: choice.on })"
                >
                  {{ choice.text }}
                </button>
              }
            </div>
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
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Council);

  readonly selected = input.required<string | null>();

  protected readonly choices = [
    { text: 'Ja', on: true },
    { text: 'Nein', on: false },
  ];
  protected readonly votes = computed(() => this.game.inCouncil().includes(this.game.me()));

  protected readonly title = computed(() => {
    const state = this.game.state();
    switch (state?.phase) {
      case 'nominate':
        return this.game.isChair() ? 'Du hast den Vorsitz' : 'Vorschlag';
      case 'vote':
        return 'Abstimmung';
      case 'discard':
      case 'enact':
        return 'Bitte schweigen';
      case 'veto':
        return 'Veto?';
      case 'use':
        return 'Sonderrecht';
    }
    if (state?.winner) {
      return state.winner === 'pilots' ? 'Die Lotsen gewinnen' : 'Die Schmuggler gewinnen';
    }
    return 'Warteraum';
  });

  protected readonly text = computed(() => {
    const state = this.game.state();
    const chair = this.store.name(state?.chair);
    const office = this.store.name(state?.office);
    const mine = this.game.isChair();
    switch (state?.phase) {
      case 'nominate':
        return mine
          ? 'Wähle im Kreis jemanden fürs Hafenamt.'
          : `${chair} sucht jemanden fürs Hafenamt.`;
      case 'vote':
        return `${chair} schlägt ${office} fürs Hafenamt vor.`;
      case 'discard':
        return mine ? 'Lege einen Erlass weg.' : `${chair} sichtet drei Erlasse.`;
      case 'enact':
        return this.game.isOffice()
          ? 'Wähle, was in Kraft tritt.'
          : `${office} wählt aus zwei Erlassen.`;
      case 'veto':
        return mine
          ? `${office} möchte beide Erlasse verwerfen.`
          : `${office} bittet ${chair} um ein Veto.`;
      case 'use':
        return this.powerText(mine, chair);
    }
    switch (state?.reason) {
      case 'light':
        return 'Fünf Licht-Erlasse sind in Kraft.';
      case 'fog':
        return 'Sechs Nebel-Erlasse sind in Kraft.';
      case 'crow':
        return 'Die Nebelkrähe sitzt im Hafenamt.';
      case 'expelled':
        return 'Die Nebelkrähe wurde ausgeschlossen.';
    }
    return 'Gleich geht es los: Der Hafenrat';
  });

  /** What you can do with the person who is selected in the circle. */
  protected readonly action = computed(() => {
    const state = this.game.state();
    const id = this.selected();
    if (!state || !id || !this.game.isChair()) return undefined;
    const name = this.store.name(id);
    if (state.phase === 'nominate') {
      return state.barred?.includes(id) ? undefined : { id, text: `${name} vorschlagen` };
    }
    if (state.phase !== 'use' || !state.targets?.includes(id)) return undefined;
    switch (state.power) {
      case 'check':
        return { id, text: `${name} überprüfen` };
      case 'appoint':
        return { id, text: `Vorsitz an ${name}` };
      case 'expel':
        return { id, text: `${name} ausschließen` };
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
          ? 'Wähle im Kreis, wessen Zugehörigkeit du erfahren willst.'
          : `${chair} darf eine Person überprüfen.`;
      case 'peek':
        return mine
          ? 'Du siehst die nächsten drei Erlasse.'
          : `${chair} sieht die nächsten drei Erlasse.`;
      case 'appoint':
        return mine
          ? 'Wähle im Kreis, wer als Nächstes den Vorsitz hat.'
          : `${chair} bestimmt den nächsten Vorsitz.`;
    }
    return mine
      ? 'Wähle im Kreis, wen du aus dem Rat ausschließt.'
      : `${chair} schließt jemanden aus dem Rat aus.`;
  }
}
