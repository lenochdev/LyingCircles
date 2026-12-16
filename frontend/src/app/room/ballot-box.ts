import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RoomStore } from '../core/room-store';

/** Votes for somebody who is selected in the circle. */
@Component({
  selector: 'app-ballot-box',
  template: `
    <p class="text-lamp font-semibold">{{ voted() }} von {{ total() }} haben gewählt</p>
    @if (canVote()) {
      @if (choice(); as choice) {
        <button type="button" class="btn btn-primary" (click)="cast.emit(choice)">
          Für {{ store.name(choice) }} stimmen
        </button>
      } @else if (own(); as own) {
        <p>Du stimmst für {{ store.name(own) }}.</p>
        <button type="button" class="btn" (click)="cast.emit('')">Stimme zurückziehen</button>
      } @else {
        <p class="text-muted text-sm">Wähle jemanden im Kreis.</p>
      }
    }
  `,
  host: { class: 'flex flex-col items-center gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BallotBox {
  protected readonly store = inject(RoomStore);

  readonly selected = input.required<string | null>();
  /** Whom you can vote for. */
  readonly candidates = input.required<string[]>();
  readonly own = input<string>();
  readonly canVote = input.required<boolean>();
  readonly voted = input.required<number>();
  readonly total = input.required<number>();
  /** The id of the chosen person, or '' to take the vote back. */
  readonly cast = output<string>();

  protected readonly choice = computed(() => {
    const id = this.selected();
    return id && id !== this.own() && this.candidates().includes(id) ? id : undefined;
  });
}
