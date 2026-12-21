import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { LucideBellRing } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Effects } from '../core/effects';
import { RoomStore } from '../core/room-store';

/**
 * The gong that calls everybody back to the main place. Everybody hears it;
 * whoever is in a side room or a talk is asked to come, until they do or say
 * later.
 */
@Component({
  selector: 'app-call-back',
  imports: [LucideBellRing, TranslatePipe],
  template: `
    <div aria-live="assertive">
      @if (shown()) {
        <div
          class="bg-ink text-night pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg px-4 py-2 shadow-lg"
        >
          <svg lucideBellRing size="20" aria-hidden="true"></svg>
          <span class="mr-auto font-medium text-pretty">{{
            'room.callBack.text' | translate
          }}</span>
          <span class="flex gap-2">
            <button type="button" class="btn bg-night text-ink hover:bg-night/80" (click)="back()">
              {{ 'room.callBack.back' | translate }}
            </button>
            <button
              type="button"
              class="btn border-night text-night hover:bg-night/10 border bg-transparent"
              (click)="later.set(calls())"
            >
              {{ 'room.callBack.later' | translate }}
            </button>
          </span>
        </div>
      }
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CallBack {
  private readonly store = inject(RoomStore);
  private readonly effects = inject(Effects);

  protected readonly calls = computed(() => this.store.state()?.calls ?? 0);
  /** The call you have put off, so that only the next one asks again. */
  protected readonly later = signal(-1);
  protected readonly shown = computed(
    () => !!this.store.state()?.you.called && this.later() !== this.calls(),
  );

  constructor() {
    let heard: number | undefined;
    effect(() => {
      if (!this.store.state()) return;
      const calls = this.calls();
      // Not when you come in, only when it sounds while you are there.
      if (heard !== undefined && calls > heard) this.effects.play('gong');
      heard = calls;
    });
  }

  /** Out of the talk, or out of the side room. */
  protected back(): void {
    const state = this.store.state();
    if (!state) return;
    const you = state.you;
    const talking = state.talks?.some((t) => t.space === you.space && t.peers.includes(you.id));
    this.store.send(
      talking ? { type: 'leaveTalk' } : { type: 'move', space: state.spaces[0]?.id ?? '' },
    );
  }
}
