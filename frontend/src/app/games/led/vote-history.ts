import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideHistory } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Menu } from '../../room/menu';
import { Led } from './led';
import { nominationResult, pollResult } from './vote-lines';

/**
 * The finished votes of the game day by day, newest first, in a menu at the top for
 * those who know everything: who nominated whom, who raised a hand, and what the
 * game masters made of it.
 */
@Component({
  selector: 'app-vote-history',
  imports: [Menu, TranslatePipe],
  template: `
    @if (shown()) {
      <app-menu name="history" [label]="'games.led.history.label' | translate" [icon]="icon">
        @for (day of days(); track day.round) {
          <section class="panel" [attr.aria-labelledby]="'history-day-' + day.round">
            <h2 class="panel-title" [id]="'history-day-' + day.round">
              {{ 'games.led.history.day' | translate: { n: day.round } }}
            </h2>
            <ul class="space-y-2">
              @for (result of day.results; track $index) {
                <li>
                  <span class="font-medium">{{ result.title }}</span>
                  @for (line of result.lines; track $index) {
                    <span class="text-muted block text-sm text-pretty">{{ line }}</span>
                  }
                </li>
              }
            </ul>
          </section>
        } @empty {
          <p class="text-muted text-sm text-pretty">
            {{ 'games.led.history.empty' | translate }}
          </p>
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteHistory {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly icon = LucideHistory;
  protected readonly shown = computed(
    () =>
      (this.store.isLeader() || this.store.seesAll()) &&
      (this.store.state()?.stage !== 'lobby' || this.led.aftermath()),
  );
  protected readonly days = computed(() => {
    const state = this.led.state();
    const name = (id: string) => state?.left?.[id] ?? this.store.name(id);
    return [...(state?.history ?? [])].reverse().map((day) => ({
      round: day.round,
      results: [
        ...day.nominations.map((n) => nominationResult(n, name, this.i18n, false)),
        ...day.polls.map((poll, i) => pollResult(poll, i, (id) => this.led.answer(id), this.i18n)),
      ],
    }));
  });
}
