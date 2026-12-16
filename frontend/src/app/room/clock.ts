import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

/** Counts down. It runs on its own between two messages of the server. */
@Component({
  selector: 'app-clock',
  template: `{{ text() }}`,
  host: { role: 'timer', class: 'tabular-nums', '[class.text-evil]': 'seconds() <= warnAt()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Clock {
  /** How many milliseconds were left when the state arrived. */
  readonly left = input.required<number>();
  /** From how many seconds on it looks urgent. */
  readonly warnAt = input(30);

  private readonly now = signal(performance.now());
  private readonly end = computed(() => performance.now() + this.left());
  /** Never more than there were, as the last tick was before the state arrived. */
  protected readonly seconds = computed(() =>
    Math.ceil(Math.max(0, Math.min(this.left(), this.end() - this.now())) / 1000),
  );
  protected readonly text = computed(() => {
    const seconds = this.seconds();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(performance.now()), 250);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
