import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Led } from './led';
import { decimal } from './votes';

/** The range of the slider, in seconds per seat, and its steps, as the server takes them. */
const SLOWEST = 3;
const FASTEST = 0.4;
const STEP = 0.2;
const USUAL = 2;

/**
 * How fast the hands are counted around the circle, in the house rules. The game
 * masters can change it at any time, also while a vote goes on.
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
        [step]="step"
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
  protected readonly step = STEP;
  private readonly set = computed(() => this.led.state()?.rules.voteSeconds || USUAL);
  /** Where the slider was moved to, until the new time is set. */
  private readonly moved = linkedSignal<number, number | undefined>({
    source: this.set,
    computation: () => undefined,
  });
  protected readonly seconds = computed(
    () => this.moved() ?? Math.min(SLOWEST, Math.max(FASTEST, this.set())),
  );
  protected readonly shown = computed(() =>
    this.i18n.t('games.led.voteSpeed.value', {
      seconds: decimal(this.seconds(), this.i18n.lang()),
    }),
  );

  protected move(event: Event): void {
    // Steps of 0.2 do not add up exactly in binary, so the value is rounded to them.
    const value = Number((event.target as HTMLInputElement).value);
    this.moved.set(Math.round(value / STEP) * STEP);
  }

  protected send(): void {
    this.led.send({ type: 'setVoteSpeed', seconds: this.seconds() });
  }
}
