import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideDoorOpen, LucideUsers } from '@lucide/angular';
import { request } from '../core/sessions';

/** How many rooms are open and how many people play in them, as the server counts them. */
interface Stats {
  rooms: number;
  players: number;
}

/** How often the numbers are fetched again while the page is shown. */
const INTERVAL_MS = 30_000;

/**
 * How busy the server is right now: how many rooms are open and how many people play in them.
 * Nothing about any one room shows, not even what it plays. The numbers are fetched again every
 * half minute while the page is visible; if the server cannot be reached, nothing shows.
 */
@Component({
  selector: 'app-activity',
  imports: [TranslatePipe, LucideDoorOpen, LucideUsers],
  template: `
    @if (stats(); as stats) {
      <p class="text-muted flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-live="polite">
        <span class="inline-flex items-center gap-1.5">
          <svg lucideDoorOpen size="16" aria-hidden="true"></svg>
          {{ 'home.activity.rooms' | translate: { count: stats.rooms } }}
        </span>
        <span class="inline-flex items-center gap-1.5">
          <svg lucideUsers size="16" aria-hidden="true"></svg>
          {{ 'home.activity.players' | translate: { count: stats.players } }}
        </span>
      </p>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Activity {
  protected readonly stats = signal<Stats | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Only in the browser, not while the page is rendered ahead of time.
    afterNextRender(() => {
      const timer = setInterval(() => {
        if (document.visibilityState === 'visible') void this.fetch();
      }, INTERVAL_MS);
      const onVisible = () => {
        if (document.visibilityState === 'visible') void this.fetch();
      };
      document.addEventListener('visibilitychange', onVisible);
      destroyRef.onDestroy(() => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisible);
      });
      void this.fetch();
    });
  }

  private async fetch(): Promise<void> {
    try {
      this.stats.set(await request<Stats>('/api/stats'));
    } catch {
      this.stats.set(null);
    }
  }
}
