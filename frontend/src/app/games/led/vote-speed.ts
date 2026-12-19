import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Led } from './led';
import { decimal } from './votes';

/** The range of the slider, in seconds per seat. */
const SLOWEST = 3;
const FASTEST = 1;

/**
 * How fast the hands are counted around the circle. The game masters can change it
 * at any time, also while a vote goes on.
 */
@Component({
  selector: 'app-vote-speed',
  imports: [TranslatePipe],
  template: `
    <label class="block">
      <span class="flex items-baseline justify-between gap-2">
        <span>{{ 'games.led.voteSpeed.label' | translate }}</span>
        <output class="text-lamp font-semibold tabular-nums">{{ shown() }}</output>
      </span>
      <input
        type="range"
        class="accent-lamp mt-1 w-full"
        step="0.5"
        [min]="fastest"
        [max]="slowest"
        [value]="seconds()"
        [attr.aria-valuetext]="shown()"
        (input)="move($event)"
        (change)="send()"
      />
    </label>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteSpeed {
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly fastest = FASTEST;
  protected readonly slowest = SLOWEST;
  /** As set, 0 for by hand. */
  private readonly set = computed(() => this.led.state()?.rules.voteSeconds ?? 0);
  /** Where the slider was moved to, until the new time is set. */
  private readonly moved = linkedSignal<number, number | undefined>({
    source: this.set,
    computation: () => undefined,
  });
  protected readonly seconds = computed(
    () => this.moved() ?? Math.min(SLOWEST, Math.max(FASTEST, this.set() || 2)),
  );
  protected readonly shown = computed(() => {
    const seconds = this.moved() ?? this.set();
    return seconds
      ? this.i18n.t('games.led.voteSpeed.value', { seconds: decimal(seconds, this.i18n.lang()) })
      : this.i18n.t('games.led.voteSpeed.byHand');
  });

  protected move(event: Event): void {
    this.moved.set(Number((event.target as HTMLInputElement).value));
  }

  protected send(): void {
    this.led.send({ type: 'setVoteSpeed', seconds: this.seconds() });
  }
}
