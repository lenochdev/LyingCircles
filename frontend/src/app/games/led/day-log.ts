import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';

/** The finished votes of the day. */
@Component({
  selector: 'app-day-log',
  template: `
    @if (votes().length) {
      <section class="panel" aria-labelledby="votes-title">
        <h2 id="votes-title" class="panel-title">Abstimmungen</h2>
        <ul class="space-y-2">
          @for (vote of votes(); track vote.target) {
            <li>
              <span class="font-medium">{{ vote.target }}: {{ vote.count }}</span>
              <span class="text-muted block text-sm"
                >Nominiert von {{ vote.by }}. Hände: {{ vote.hands || 'keine' }}</span
              >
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

  protected readonly votes = computed(() =>
    (this.led.state()?.nominations ?? [])
      .filter((n) => !n.open)
      .map((n) => ({
        target: this.store.name(n.target),
        by: this.store.name(n.by),
        count: n.votes === 1 ? '1 Stimme' : `${n.votes} Stimmen`,
        hands: n.hands.map((id) => this.store.name(id)).join(', '),
      })),
  );
}
