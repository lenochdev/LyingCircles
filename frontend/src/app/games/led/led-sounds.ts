import { Injectable, effect, inject, untracked } from '@angular/core';
import { Effect, Effects } from '../../core/effects';
import { Led } from './led';

/**
 * The sounds of the game that everybody hears: when a nomination begins, the
 * countdown before its hands are counted, the hand of the clock moving on, when
 * somebody is banished, and when night falls and day breaks. Not when the page has
 * just been loaded: only a change is news.
 */
@Injectable()
export class LedSounds {
  private readonly led = inject(Led);
  private readonly effects = inject(Effects);

  constructor() {
    const led = this.led;

    this.watch(
      () => {
        const last = led.state()?.nominations.at(-1);
        return last?.open ? `${last.by}:${last.target}:${!!last.exile}` : '';
      },
      (now, was) => (now && now !== was ? 'nomination' : undefined),
    );

    this.watch(
      () => led.countdown(),
      (now, was) => {
        if (now > 0 && now !== was) return 'countdown';
        // Not when the vote was called off: then it is not shown any more.
        return now === 0 && was > 0 && (led.vote() || led.shownVote()) ? 'countdownGo' : undefined;
      },
    );

    this.watch(
      () => {
        // The last vote, also as it ends with the last seat, where the hand gets
        // back to where it started.
        const vote = led.state()?.nominations.at(-1);
        return vote && led.state()?.rules.clockwise ? `${vote.target}:${vote.locked ?? 0}` : '';
      },
      (now, was) => {
        const [target, seats] = now.split(':');
        const [before, passed] = was.split(':');
        // One seat on, not all at once as when the hands are counted together.
        if (!now || !was || target !== before || Number(seats) !== Number(passed) + 1) {
          return undefined;
        }
        // Tick and tock in turn, by the number of seats the hand has passed, so that
        // everybody hears the same.
        return Number(seats) % 2 ? 'clockTickA' : 'clockTickB';
      },
    );

    this.watch(
      () => (led.state()?.executed ?? []).join(' '),
      (now, was) => {
        const before = new Set(was.split(' '));
        return now && now.split(' ').some((id) => !before.has(id)) ? 'execution' : undefined;
      },
    );

    this.watch(
      // Out of the lobby, the first night falls as the game begins.
      () => led.state()?.phase ?? '',
      (now, was) => {
        if (now === was) return undefined;
        return now === 'night' ? 'dusk' : now === 'day' ? 'dawn' : undefined;
      },
    );
  }

  /**
   * Plays the effect that the change of a value calls for, if any. The first value,
   * as the page is loaded, only sets the start.
   */
  private watch<T>(value: () => T, sound: (now: T, was: T) => Effect | undefined): void {
    let was: { value: T } | undefined;
    effect(() => {
      const now = value();
      if (!this.led.state()) return;
      const before = was;
      was = { value: now };
      if (!before) return;
      const effect = untracked(() => sound(now, before.value));
      if (effect) this.effects.play(effect);
    });
  }
}
