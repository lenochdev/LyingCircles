import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Arg, I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Result, Results } from '../../room/results';
import { countVotes, tally } from '../../room/tally';
import { Led } from './led';

/**
 * The finished votes of the day. Only the leaders get a list of the nominations;
 * everybody else keeps them in mind.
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
    const state = this.led.state();
    const t = (key: string, args?: Record<string, Arg>) => this.i18n.t(key, args);
    const name = (id: string) => state?.left?.[id] ?? this.store.name(id);
    const listed = this.store.isLeader() || this.store.seesAll();
    const nominations = listed ? (state?.nominations ?? []).filter((n) => !n.open) : [];
    const polls = (state?.polls ?? []).filter((p) => !p.open);
    return [
      ...nominations.map((n) => {
        const secret = n.blind && !this.store.showsAll() && !this.led.over();
        const target = n.target ? name(n.target) : t('games.led.dayLog.leader');
        const by = n.by ? name(n.by) : t('games.led.dayLog.byLeader');
        const hands = n.hands.map(name).join(', ') || t('games.led.dayLog.none');
        const title = n.exile ? t('games.led.dayLog.exileOf', { name: target }) : target;
        return {
          title: `${title}: ${secret ? t('games.led.dayLog.secret') : countVotes(n.votes, this.i18n)}`,
          lines: [
            [
              t(n.exile ? 'games.led.dayLog.called' : 'games.led.dayLog.nominated', { by }),
              secret ? '' : t('games.led.dayLog.hands', { names: hands }),
            ]
              .filter(Boolean)
              .join(' '),
          ],
        };
      }),
      ...polls.map((poll, i) => ({
        title: poll.text || t('games.led.dayLog.ballot', { n: i + 1 }),
        lines: tally(poll.votes, (id) => this.led.answer(id), this.i18n),
      })),
    ];
  });
}
