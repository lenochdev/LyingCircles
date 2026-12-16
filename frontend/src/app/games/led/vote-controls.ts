import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Led } from './led';
import { nextSeat } from './votes';

/** Counts the vote that is going on, all at once or one seat after another. */
@Component({
  selector: 'app-vote-controls',
  template: `
    @if (clock(); as clock) {
      @if (clock.running) {
        <button type="button" class="btn btn-primary" (click)="led.send({ type: 'pauseVote' })">
          Anhalten
        </button>
      } @else if (clock.timed) {
        <button type="button" class="btn btn-primary" (click)="led.send({ type: 'startVote' })">
          {{ clock.begun ? 'Weiterzählen' : 'Reihum zählen' }}
        </button>
      }
      <button
        type="button"
        class="btn"
        [class.btn-primary]="!clock.timed"
        (click)="led.send({ type: 'stepVote' })"
      >
        {{ clock.next }} jetzt zählen
      </button>
    }
    <button
      type="button"
      class="btn"
      [class.btn-primary]="!clock()"
      (click)="led.send({ type: 'closeVote' })"
    >
      {{ clock() ? 'Alle auf einmal zählen' : 'Auszählen' }}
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

  protected readonly clock = computed(() => {
    const vote = this.led.vote();
    const rules = this.led.state()?.rules;
    if (!vote || !rules?.clockwise) return undefined;
    const timed = (rules.voteSeconds ?? 0) > 0;
    const next = nextSeat(vote);
    return {
      timed,
      running: timed && vote.running,
      begun: next !== undefined,
      next: this.led.player(next ?? vote.order?.[0])?.name ?? 'Nächste Stimme',
    };
  });

  protected readonly cancel = computed(() => {
    if (this.led.poll()) return 'Wahl abbrechen';
    return this.led.vote()?.exile ? 'Abstimmung abbrechen' : 'Nominierung für ungültig erklären';
  });
}
