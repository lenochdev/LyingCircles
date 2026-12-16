import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Kind } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { ENGINES } from '../../games/registry';

/** Lets the host choose what to play next. */
@Component({
  selector: 'app-game-picker',
  template: `
    <section class="panel" aria-labelledby="game-title">
      <h2 id="game-title" class="panel-title">Spiel</h2>
      <fieldset class="space-y-1" aria-labelledby="game-title">
        @for (kind of kinds(); track kind.id) {
          <label
            class="hover:bg-raised flex cursor-pointer items-start gap-3 rounded-lg p-2"
            [class.bg-raised]="kind.id === store.kind()?.id"
          >
            <input
              type="radio"
              name="game"
              class="accent-lamp mt-1 size-4 shrink-0"
              [value]="kind.id"
              [checked]="kind.id === store.kind()?.id"
              (change)="pick(kind)"
            />
            <span class="min-w-0">
              <span class="font-medium">{{ kind.name }}</span>
              <span class="text-muted block text-sm">{{ facts(kind) }}</span>
              @if (kind.id === store.kind()?.id) {
                <span class="mt-1 block text-sm text-pretty">{{ kind.text }}</span>
              }
            </span>
          </label>
        }
      </fieldset>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamePicker {
  protected readonly store = inject(RoomStore);

  /** A server may offer games that are newer than this page. */
  protected readonly kinds = computed(() =>
    this.store.kinds().filter((kind) => kind.engine in ENGINES),
  );

  protected facts(kind: Kind): string {
    const people = `${kind.min} bis ${kind.max} Personen`;
    return kind.led ? `${people} und eine Spielleitung` : `${people}, ohne Spielleitung`;
  }

  protected pick(kind: Kind): void {
    this.store.send({ type: 'pick', game: kind.id });
  }
}
