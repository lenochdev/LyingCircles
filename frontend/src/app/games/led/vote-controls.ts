import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Led } from './led';
import { nextSeat } from './votes';

/**
 * Counts the vote that is going on, all at once or one seat after another with the
 * time per seat of the house rules.
 */
@Component({
  selector: 'app-vote-controls',
  imports: [TranslatePipe],
  template: `
    @if (clock(); as clock) {
      @if (clock.running) {
        <button type="button" class="btn btn-primary" (click)="led.send({ type: 'pauseVote' })">
          {{ 'games.led.voteControls.pause' | translate }}
        </button>
      } @else {
        <button type="button" class="btn btn-primary" (click)="led.send({ type: 'startVote' })">
          {{
            (clock.begun ? 'games.led.voteControls.goOn' : 'games.led.voteControls.start')
              | translate
          }}
        </button>
      }
    }
    <button
      type="button"
      class="btn"
      [class.btn-primary]="!clock()"
      (click)="led.send({ type: 'closeVote' })"
    >
      {{ (clock() ? 'games.led.voteControls.all' : 'games.led.voteControls.count') | translate }}
    </button>
    <button type="button" class="btn" (click)="led.send({ type: 'cancelVote' })">
      {{ cancel() }}
    </button>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteControls {
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly clock = computed(() => {
    const vote = this.led.vote();
    const rules = this.led.state()?.rules;
    if (!vote || !rules?.clockwise) return undefined;
    return { running: !!vote.running, begun: nextSeat(vote) !== undefined };
  });

  protected readonly cancel = computed(() => {
    if (this.led.poll()) return this.i18n.t('games.led.voteControls.cancelPoll');
    return this.i18n.t(
      this.led.vote()?.exile
        ? 'games.led.voteControls.cancelExile'
        : 'games.led.voteControls.cancelNomination',
    );
  });
}
