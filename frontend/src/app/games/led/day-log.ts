import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { Poll } from './protocol';

interface Result {
  title: string;
  lines: string[];
}

/** The finished votes of the day. */
@Component({
  selector: 'app-day-log',
  template: `
    @if (results().length) {
      <section class="panel" aria-labelledby="votes-title">
        <h2 id="votes-title" class="panel-title">Abstimmungen</h2>
        <ul class="space-y-2">
          @for (result of results(); track $index) {
            <li>
              <span class="font-medium">{{ result.title }}</span>
              @for (line of result.lines; track $index) {
                <span class="text-muted block text-sm">{{ line }}</span>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayLog {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);

  protected readonly results = computed<Result[]>(() => {
    const state = this.led.state();
    const nominations = (state?.nominations ?? []).filter((n) => !n.open);
    const polls = (state?.polls ?? []).filter((p) => !p.open);
    return [
      ...nominations.map((n) => ({
        title: `${this.store.name(n.target)}: ${count(n.votes)}`,
        lines: [`Nominiert von ${this.store.name(n.by)}. Hände: ${this.names(n.hands) || 'keine'}`],
      })),
      ...polls.map((poll, i) => ({ title: `${i + 1}. Wahl`, lines: this.tally(poll) })),
    ];
  });

  /** One line for everybody who got votes, most votes first. */
  private tally(poll: Poll): string[] {
    const votes = new Map<string, string[]>();
    for (const [voter, choice] of Object.entries(poll.votes)) {
      votes.set(choice, [...(votes.get(choice) ?? []), voter]);
    }
    if (votes.size === 0) return ['Niemand hat gewählt.'];
    return [...votes]
      .sort(([, a], [, b]) => b.length - a.length)
      .map(([id, by]) => `${this.store.name(id)}: ${count(by.length)} (${this.names(by)})`);
  }

  private names(ids: string[]): string {
    return ids.map((id) => this.store.name(id)).join(', ');
  }
}

function count(votes: number): string {
  return votes === 1 ? '1 Stimme' : `${votes} Stimmen`;
}
