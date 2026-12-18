import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideArmchair, LucideArrowDown, LucideArrowUp } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { MAX_PEOPLE } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { Menu } from '../menu';
import { SameView } from '../same-view';

/** The menu for how many people can sit in the circle, and in which order they do. */
@Component({
  selector: 'app-seats',
  imports: [LucideArrowDown, LucideArrowUp, Menu, SameView, TranslatePipe],
  template: `
    <app-menu name="seats" [label]="'room.lobby.seats.label' | translate" [icon]="icon">
      <div class="panel">
        <p class="mb-3 font-semibold">
          {{ 'room.lobby.seats.taken' | translate: { taken: taken(), all: seats().length } }}
        </p>
        <label class="flex items-center gap-3">
          <span class="flex-1">{{ 'room.lobby.seats.count' | translate }}</span>
          <select class="field w-auto" (change)="resize($event)">
            @for (count of counts(); track count) {
              <option [value]="count" [selected]="count === seats().length">{{ count }}</option>
            }
          </select>
        </label>
        @if (taken() < seats().length) {
          <p class="text-muted mt-2 text-sm text-pretty">
            {{ 'room.lobby.seats.free' | translate }}
          </p>
        }
        <app-same-view class="mt-3" />
        <ol class="mt-3 space-y-1">
          @for (
            person of seats();
            track person?.id ?? $index;
            let i = $index, first = $first, last = $last
          ) {
            <li class="flex min-h-10 items-center gap-1">
              @if (person) {
                <span class="min-w-0 flex-1 truncate">{{ person.name }}</span>
                <button
                  type="button"
                  class="btn btn-quiet"
                  [disabled]="first"
                  [attr.aria-label]="'room.lobby.seats.up' | translate: { name: person.name }"
                  (click)="move(person.id, i - 1)"
                >
                  <svg lucideArrowUp size="20"></svg>
                </button>
                <button
                  type="button"
                  class="btn btn-quiet"
                  [disabled]="last"
                  [attr.aria-label]="'room.lobby.seats.down' | translate: { name: person.name }"
                  (click)="move(person.id, i + 1)"
                >
                  <svg lucideArrowDown size="20"></svg>
                </button>
                @if (!person.host) {
                  <button
                    type="button"
                    class="btn btn-quiet text-sm"
                    [attr.aria-label]="
                      'room.lobby.seats.removeOne' | translate: { name: person.name }
                    "
                    (click)="store.send({ type: 'kick', target: person.id })"
                  >
                    {{ 'room.lobby.seats.remove' | translate }}
                  </button>
                }
              } @else {
                <span class="text-muted">{{ 'room.lobby.seats.empty' | translate }}</span>
              }
            </li>
          }
        </ol>
      </div>
    </app-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Seats {
  protected readonly store = inject(RoomStore);

  protected readonly icon = LucideArmchair;
  protected readonly seats = this.store.seats;
  protected readonly taken = computed(() => this.store.players().length);

  /** Nobody has to stand up, so there are at least as many seats as people. */
  protected readonly counts = computed(() => {
    const least = Math.max(1, this.taken());
    const most = MAX_PEOPLE - this.store.leaders().length;
    return Array.from({ length: most - least + 1 }, (_, i) => least + i);
  });

  protected resize(event: Event): void {
    const count = Number((event.target as HTMLSelectElement).value);
    this.store.send({ type: 'setSeats', count });
  }

  protected move(target: string, seat: number): void {
    const other = this.seats()[seat];
    this.store.send(
      other ? { type: 'swapSeats', target, other: other.id } : { type: 'sit', target, seat },
    );
  }
}
