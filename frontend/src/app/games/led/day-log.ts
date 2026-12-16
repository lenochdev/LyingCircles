import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Result, Results } from '../../room/results';
import { countVotes, tally } from '../../room/tally';
import { Led } from './led';

/** The finished votes of the day. */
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

  protected readonly results = computed<Result[]>(() => {
    const state = this.led.state();
    const name = (id: string) => this.store.name(id);
    const nominations = (state?.nominations ?? []).filter((n) => !n.open);
    const polls = (state?.polls ?? []).filter((p) => !p.open);
    return [
      ...nominations.map((n) => ({
        title: `${name(n.target)}: ${countVotes(n.votes)}`,
        lines: [`Nominiert von ${name(n.by)}. Hände: ${n.hands.map(name).join(', ') || 'keine'}`],
      })),
      ...polls.map((poll, i) => ({ title: `${i + 1}. Wahl`, lines: tally(poll.votes, name) })),
    ];
  });
}
