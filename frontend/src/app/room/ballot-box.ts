import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';

/** Votes for somebody who is selected in the circle. */
@Component({
  selector: 'app-ballot-box',
  imports: [TranslatePipe],
  template: `
    <p class="text-lamp font-semibold">
      {{ 'room.ballotBox.voted' | translate: { voted: voted(), total: total() } }}
    </p>
    @if (canVote()) {
      @if (choice(); as choice) {
        <button type="button" class="btn btn-primary" (click)="cast.emit(choice)">
          {{ 'room.ballotBox.voteFor' | translate: { name: store.name(choice) } }}
        </button>
      } @else if (own(); as own) {
        <p>
          {{ 'room.ballotBox.yours' | translate: { name: store.name(own) } }}
        </p>
        <button type="button" class="btn" (click)="cast.emit('')">
          {{ 'room.ballotBox.withdraw' | translate }}
        </button>
      } @else {
        <p class="text-muted text-sm">{{ 'room.ballotBox.pick' | translate }}</p>
      }
    }
  `,
  host: { class: 'flex flex-col items-center gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BallotBox {
  protected readonly store = inject(RoomStore);

  readonly selected = input.required<string | null>();
  /** Whom you can vote for. */
  readonly candidates = input.required<string[]>();
  readonly own = input<string>();
  readonly canVote = input.required<boolean>();
  readonly voted = input.required<number>();
  readonly total = input.required<number>();
  /** The id of the chosen person, or '' to take the vote back. */
  readonly cast = output<string>();

  protected readonly choice = computed(() => {
    const id = this.selected();
    return id && id !== this.own() && this.candidates().includes(id) ? id : undefined;
  });
}
