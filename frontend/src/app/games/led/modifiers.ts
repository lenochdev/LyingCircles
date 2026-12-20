import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { LucideWandSparkles } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Herald } from '../../room/board';
import { Menu } from '../../room/menu';
import { Led } from './led';
import { Modifier } from './protocol';

/**
 * The modifiers that are on, in a menu on the left edge that everybody sees as long
 * as there are any, spectators included. When one is switched on or off, the board
 * says so in the middle of the circle. Game masters switch them on where they set up
 * the roles, and off there or here, before the start.
 */
@Component({
  selector: 'app-modifiers',
  imports: [Menu, TranslatePipe],
  template: `
    @if (led.modifiers().length) {
      <app-menu
        name="modifiers"
        edge="left"
        [label]="'games.led.modifiers.title' | translate"
        [icon]="icon"
        [badge]="led.modifiers().length"
      >
        <p class="text-muted text-sm text-pretty">
          {{ 'games.led.modifiers.about' | translate }}
        </p>
        @for (id of led.modifiers(); track id) {
          <section class="panel" [attr.aria-labelledby]="'modifier-' + id">
            <h3 class="font-semibold" [id]="'modifier-' + id">
              {{ 'games.led.modifiers.' + id + '.name' | translate }}
            </h3>
            <p class="mt-1 text-sm text-pretty">
              {{ 'games.led.modifiers.' + id + '.about' | translate }}
            </p>
            @if (switchable()) {
              <button
                type="button"
                class="btn mt-3 w-full"
                [disabled]="id === 'byHand' && changed()"
                (click)="led.send({ type: 'setModifier', modifier: id, on: false })"
              >
                {{ 'games.led.modifiers.off' | translate }}
              </button>
              @if (id === 'byHand' && changed()) {
                <p class="text-muted mt-2 text-sm text-pretty">
                  {{ 'games.led.modifiers.changed' | translate }}
                </p>
              }
            }
          </section>
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Modifiers {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);
  protected readonly led = inject(Led);

  protected readonly icon = LucideWandSparkles;
  /** Game masters switch them off before the start. */
  protected readonly switchable = computed(
    () => this.store.isLeader() && this.store.state()?.stage === 'lobby',
  );
  /** A role was changed by hand, which keeps that modifier on until the next deal. */
  protected readonly changed = computed(() => !!this.led.state()?.changedByHand);

  constructor() {
    const herald = inject(Herald);
    // Not when the page has just been loaded: only a change is news.
    let before: readonly Modifier[] | undefined;
    effect(() => {
      const state = this.led.state();
      if (!state) return;
      const now = state.modifiers ?? [];
      const was = before;
      before = now;
      if (!was) return;
      const on = now.find((id) => !was.includes(id));
      const off = was.find((id) => !now.includes(id));
      const id = on ?? off;
      if (!id) return;
      untracked(() =>
        herald.say({
          icon: this.icon,
          text: this.i18n.t(
            on ? 'games.led.modifiers.switchedOn' : 'games.led.modifiers.switchedOff',
            {
              name: this.i18n.t(`games.led.modifiers.${id}.name`),
            },
          ),
        }),
      );
    });
  }
}
