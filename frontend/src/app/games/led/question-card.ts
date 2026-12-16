import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';

/** A question whose answers are not people, so that they are not in the circle. */
@Component({
  selector: 'app-question-card',
  template: `
    @if (led.ownAnswers()) {
      <section class="panel" aria-labelledby="question-title">
        <h2 id="question-title" class="panel-title text-pretty">{{ led.poll()?.text }}</h2>
        <ul class="grid gap-2">
          @for (option of led.poll()?.options; track option) {
            <li>
              <button
                type="button"
                class="btn w-full text-pretty"
                [class.btn-primary]="option === own()"
                [attr.aria-pressed]="option === own()"
                [disabled]="!led.state()?.mayVote"
                (click)="choose(option)"
              >
                {{ led.answer(option) }}
              </button>
            </li>
          }
        </ul>
        @if (led.state()?.mayVote) {
          <p class="text-muted mt-2 text-sm text-pretty">
            Bis zur Auszählung sieht niemand deine Antwort. Noch einmal antippen zieht sie zurück.
          </p>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionCard {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  protected readonly own = computed(() => this.led.poll()?.votes[this.store.state()?.you.id ?? '']);

  protected choose(option: string): void {
    this.led.send({ type: 'cast', target: option === this.own() ? '' : option });
  }
}
