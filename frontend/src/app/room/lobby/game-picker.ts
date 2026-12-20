import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { LucideJoystick } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { Kind } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { ENGINES } from '../../games/registry';
import { Menu } from '../menu';

/** The menu where hosts choose what to play next. */
@Component({
  selector: 'app-game-picker',
  imports: [LocalPipe, Menu, TranslatePipe],
  template: `
    <app-menu name="games" [label]="'room.lobby.gamePicker.label' | translate" [icon]="icon">
      <fieldset class="panel space-y-1" aria-labelledby="games-title">
        @for (kind of kinds(); track kind.id) {
          <label
            class="hover:bg-raised flex cursor-pointer items-start gap-3 rounded-lg p-2"
            [class.bg-raised]="kind.id === chosen()"
          >
            <input
              type="radio"
              name="game"
              class="accent-lamp mt-1 size-4 shrink-0"
              [value]="kind.id"
              [checked]="kind.id === chosen()"
              (change)="pick(kind)"
            />
            <span class="min-w-0">
              <span class="font-medium">{{ kind.name | local }}</span>
              <span class="text-muted block text-sm">{{ facts(kind) }}</span>
              @if (kind.id === chosen()) {
                <span class="mt-1 block text-sm text-pretty">{{ kind.text | local }}</span>
              }
            </span>
          </label>
        }
      </fieldset>
    </app-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamePicker {
  protected readonly store = inject(RoomStore);

  protected readonly icon = LucideJoystick;
  private readonly i18n = inject(I18n);

  /** Changed at once by a choice, and back if the server refuses it. */
  protected readonly chosen = linkedSignal(() => {
    this.store.refused();
    return this.store.kind()?.id;
  });
  /** A server may offer games that are newer than this page. */
  protected readonly kinds = computed(() =>
    this.store.kinds().filter((kind) => kind.engine in ENGINES),
  );

  protected facts(kind: Kind): string {
    const key = kind.led ? 'room.lobby.gamePicker.led' : 'room.lobby.gamePicker.free';
    return this.i18n.t(key, { min: kind.min, max: kind.max });
  }

  protected pick(kind: Kind): void {
    this.chosen.set(kind.id);
    this.store.send({ type: 'pick', game: kind.id });
  }
}
