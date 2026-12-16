import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Council, DECREES } from './council';
import { Decree } from './protocol';

/** The decrees only you can see, and what you decide about them. */
@Component({
  selector: 'app-hand',
  template: `
    @if (game.state(); as state) {
      @if (state.hand; as hand) {
        <section class="panel" aria-labelledby="hand-title">
          <h2 id="hand-title" class="panel-title">
            {{ state.phase === 'discard' ? 'Welcher Erlass fällt weg?' : title() }}
          </h2>
          <div class="flex gap-2">
            @for (decree of hand; track $index) {
              <button
                type="button"
                class="btn min-h-20 flex-1"
                [class.text-good]="decree === 'light'"
                [class.text-evil]="decree === 'fog'"
                [disabled]="state.phase === 'veto'"
                [attr.aria-label]="label(decree, $index)"
                (click)="choose($index)"
              >
                {{ names[decree] }}
              </button>
            }
          </div>
          @if (state.canVeto) {
            <button type="button" class="btn mt-2 w-full" (click)="game.send({ type: 'veto' })">
              Veto vorschlagen
            </button>
          }
        </section>
      } @else if (state.next; as next) {
        <section class="panel" aria-labelledby="next-title">
          <h2 id="next-title" class="panel-title">Die nächsten drei Erlasse</h2>
          <ol class="list-decimal pl-5">
            @for (decree of next; track $index) {
              <li [class.text-good]="decree === 'light'" [class.text-evil]="decree === 'fog'">
                {{ names[decree] }}
              </li>
            }
          </ol>
          <button
            type="button"
            class="btn btn-primary mt-3 w-full"
            (click)="game.send({ type: 'use' })"
          >
            Gemerkt
          </button>
        </section>
      } @else if (state.phase === 'veto' && game.isChair()) {
        <section class="panel" aria-labelledby="veto-title">
          <h2 id="veto-title" class="panel-title">Stimmst du dem Veto zu?</h2>
          <div class="flex gap-2">
            <button
              type="button"
              class="btn flex-1"
              (click)="game.send({ type: 'answer', on: true })"
            >
              Beide verwerfen
            </button>
            <button
              type="button"
              class="btn flex-1"
              (click)="game.send({ type: 'answer', on: false })"
            >
              Ablehnen
            </button>
          </div>
        </section>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Hand {
  protected readonly game = inject(Council);

  protected readonly names = DECREES;
  protected readonly title = computed(() =>
    this.game.state()?.phase === 'veto'
      ? 'Der Vorsitz entscheidet über das Veto'
      : 'Welcher Erlass tritt in Kraft?',
  );

  protected label(decree: Decree, index: number): string {
    const verb = this.game.state()?.phase === 'discard' ? 'weglegen' : 'in Kraft setzen';
    return `${index + 1}. Erlass, ${DECREES[decree]}, ${verb}`;
  }

  protected choose(index: number): void {
    const type = this.game.state()?.phase === 'discard' ? 'discard' : 'enact';
    this.game.send({ type, index });
  }
}
