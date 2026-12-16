import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';

/** The order in which people sit. */
@Component({
  selector: 'app-seats',
  template: `
    <section class="panel" aria-labelledby="seats-title">
      <h2 id="seats-title" class="panel-title">Plätze ({{ players().length }})</h2>
      <ol class="space-y-1">
        @for (person of players(); track person.id; let i = $index, first = $first, last = $last) {
          <li class="flex min-h-10 items-center gap-1">
            <span class="min-w-0 flex-1 truncate">{{ person.name }}</span>
            <button
              type="button"
              class="btn btn-quiet"
              [disabled]="first"
              [attr.aria-label]="person.name + ' nach oben'"
              (click)="swap(i, i - 1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="btn btn-quiet"
              [disabled]="last"
              [attr.aria-label]="person.name + ' nach unten'"
              (click)="swap(i, i + 1)"
            >
              ↓
            </button>
            @if (!person.host) {
              <button
                type="button"
                class="btn btn-quiet text-sm"
                [attr.aria-label]="person.name + ' entfernen'"
                (click)="store.send({ type: 'kick', target: person.id })"
              >
                Entfernen
              </button>
            }
          </li>
        } @empty {
          <li class="text-muted">Schick den Link herum, dann füllt sich der Kreis.</li>
        }
      </ol>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Seats {
  protected readonly store = inject(RoomStore);
  protected readonly players = this.store.players;

  protected swap(a: number, b: number): void {
    const players = this.players();
    this.store.send({ type: 'swapSeats', target: players[a].id, other: players[b].id });
  }
}
