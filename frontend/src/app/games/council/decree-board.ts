import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Council } from './council';
import { LIGHT_TO_WIN, MAX_FAILED, Power } from './protocol';

/** The decrees in force, and what is still to come. */
@Component({
  selector: 'app-decree-board',
  imports: [TranslatePipe],
  template: `
    @if (game.state(); as state) {
      <section class="panel" aria-labelledby="decrees-title">
        <h2 id="decrees-title" class="panel-title">
          {{ 'games.council.decreeBoard.title' | translate }}
        </h2>
        <h3 class="text-good font-semibold">
          {{
            'games.council.decreeBoard.light'
              | translate: { done: state.light, all: light().length }
          }}
        </h3>
        <ol class="mt-1 flex gap-1" aria-hidden="true">
          @for (done of light(); track $index) {
            <li class="border-good h-3 flex-1 rounded-full border" [class.bg-good]="done"></li>
          }
        </ol>
        <h3 class="text-evil mt-3 font-semibold">
          {{ 'games.council.decreeBoard.fog' | translate: { done: state.fog, all: fog().length } }}
        </h3>
        <ol class="mt-1 flex gap-1" aria-hidden="true">
          @for (slot of fog(); track $index) {
            <li class="border-evil h-3 flex-1 rounded-full border" [class.bg-evil]="slot.done"></li>
          }
        </ol>
        <p class="text-muted mt-2 text-sm text-pretty">{{ upcoming() }}</p>
        @if (state.phase) {
          <p class="mt-2 text-sm">
            {{
              'games.council.decreeBoard.status'
                | translate: { failed: state.failed, max: maxFailed, pile: state.pile }
            }}
          </p>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecreeBoard {
  protected readonly game = inject(Council);

  private readonly i18n = inject(I18n);
  protected readonly maxFailed = MAX_FAILED;
  protected readonly light = computed(() =>
    Array.from({ length: LIGHT_TO_WIN }, (_, i) => i < (this.game.state()?.light ?? 0)),
  );
  protected readonly fog = computed(() =>
    (this.game.state()?.powers ?? []).map((power, i) => ({
      power,
      done: i < (this.game.state()?.fog ?? 0),
    })),
  );

  /** What the next fog decrees bring. */
  protected readonly upcoming = computed(() => {
    const parts = this.fog().flatMap((slot, i) =>
      slot.power && !slot.done
        ? [
            this.i18n.t('games.council.decreeBoard.at', {
              n: i + 1,
              power: this.i18n.t(`games.council.decreeBoard.powers.${slot.power}`),
            }),
          ]
        : [],
    );
    return parts.length
      ? this.i18n.t('games.council.decreeBoard.upcoming', { parts: parts.join(', ') })
      : '';
  });
}
