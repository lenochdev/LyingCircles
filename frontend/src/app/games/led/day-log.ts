import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Result, Results } from '../../room/results';
import { Led } from './led';
import { pollResult } from './vote-lines';

/**
 * The finished polls of the day, for players and visitors. Nominations they keep in
 * mind; those who know everything look back on all votes in the history menu.
 */
@Component({
  selector: 'app-day-log',
  imports: [Results],
  template: `
    @if (results().length) {
      <app-results [results]="results()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayLog {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly results = computed<Result[]>(() => {
    if (this.store.isLeader() || this.led.state()?.history) return [];
    return (this.led.state()?.polls ?? [])
      .filter((p) => !p.open)
      .map((poll, i) => pollResult(poll, i, (id) => this.led.answer(id), this.i18n));
  });
}
