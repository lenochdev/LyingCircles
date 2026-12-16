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
    const name = (id: string) => state?.left?.[id] ?? this.store.name(id);
    const nominations = (state?.nominations ?? []).filter((n) => !n.open);
    const polls = (state?.polls ?? []).filter((p) => !p.open);
    return [
      ...nominations.map((n) => {
        const secret = n.blind && !this.store.isLeader();
        const target = `${n.exile ? 'Exil für ' : ''}${n.target ? name(n.target) : 'Spielleitung'}`;
        const by = n.by ? name(n.by) : 'der Spielleitung';
        return {
          title: `${target}: ${secret ? 'verdeckt' : countVotes(n.votes)}`,
          lines: [
            `${n.exile ? 'Beantragt' : 'Nominiert'} von ${by}.` +
              (secret ? '' : ` Hände: ${n.hands.map(name).join(', ') || 'keine'}`),
          ],
        };
      }),
      ...polls.map((poll, i) => ({
        title: poll.text || `${i + 1}. Wahl`,
        lines: tally(poll.votes, (id) => this.led.answer(id)),
      })),
    ];
  });
}
