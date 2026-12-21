import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { nextSeat } from './votes';

/**
 * Begins the nomination going on, or the one counted last, all over again, or calls
 * it off, until the game masters have decided on it. The votes it used up come back.
 */
@Component({
  selector: 'app-vote-undo',
  imports: [TranslatePipe],
  template: `
    <button type="button" class="btn" (click)="led.send({ type: 'restartVote' })">
      {{ 'games.led.voteControls.restart' | translate }}
    </button>
    <button type="button" class="btn" (click)="led.send({ type: 'cancelVote' })">
      {{ 'games.led.voteControls.cancelNomination' | translate }}
    </button>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteUndo {
  protected readonly led = inject(Led);
}

/**
 * Counts the vote that is going on, all at once or one seat after another with the
 * time per seat of the house rules. Afterwards the game masters accept or reject a
 * nomination that could send somebody away. Until then they can call a nomination
 * off or begin it again, see Undo.
 */
@Component({
  selector: 'app-vote-controls',
  imports: [TranslatePipe, VoteUndo],
  template: `
    @if (judged(); as judged) {
      <p class="text-sm text-pretty">{{ judged }}</p>
      <button type="button" class="btn btn-primary" (click)="judge(true)">
        {{ 'games.led.voteControls.accept' | translate }}
      </button>
      <button type="button" class="btn" (click)="judge(false)">
        {{ 'games.led.voteControls.reject' | translate }}
      </button>
      <app-vote-undo />
    } @else {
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
        (click)="led.send({ type: 'closeVote', on: true })"
      >
        {{
          (led.countdown()
            ? 'games.led.voteControls.now'
            : clock()
              ? 'games.led.voteControls.all'
              : 'games.led.voteControls.count'
          ) | translate
        }}
      </button>
      @if (led.poll() || led.vote()?.exile) {
        <button type="button" class="btn" (click)="led.send({ type: 'cancelVote' })">
          {{ cancel() }}
        </button>
      } @else {
        <app-vote-undo />
      }
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteControls {
  protected readonly led = inject(Led);
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  protected readonly clock = computed(() => {
    const vote = this.led.vote();
    const rules = this.led.state()?.rules;
    if (!vote || !rules?.clockwise) return undefined;
    return { running: !!vote.running, begun: nextSeat(vote) !== undefined };
  });

  /** What accepting the nomination would do: send somebody away, or make a tie. */
  protected readonly judged = computed(() => {
    const vote = this.led.judging();
    if (!vote) return undefined;
    const banished = this.led.words()?.banished ?? '';
    // It waits for a verdict with fewer votes than it needed only as a tie.
    return vote.votes < vote.needed
      ? this.i18n.t('games.led.voteControls.ifTie', { banished })
      : this.i18n.t('games.led.voteControls.ifAccepted', {
          name: this.led.player(vote.target)?.name ?? this.store.name(vote.target),
          banished,
        });
  });

  protected judge(accept: boolean): void {
    this.led.send({ type: 'judgeNomination', on: accept });
  }

  protected readonly cancel = computed(() =>
    this.i18n.t(
      this.led.poll() ? 'games.led.voteControls.cancelPoll' : 'games.led.voteControls.cancelExile',
    ),
  );
}
