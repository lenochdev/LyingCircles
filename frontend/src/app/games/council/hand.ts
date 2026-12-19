import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Council } from './council';
import { Decree } from './protocol';

/** The decrees only you can see, and what you decide about them. */
@Component({
  selector: 'app-hand',
  imports: [TranslatePipe],
  template: `
    @if (game.state(); as state) {
      @if (state.hand; as hand) {
        <section class="panel" aria-labelledby="hand-title">
          <h2 id="hand-title" class="panel-title">
            {{
              state.phase === 'discard' ? ('games.council.hand.discardTitle' | translate) : title()
            }}
          </h2>
          @if (!store.covered()) {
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
                  {{ game.decreeName(decree) }}
                </button>
              }
            </div>
            @if (state.canVeto) {
              <button type="button" class="btn mt-2 w-full" (click)="game.send({ type: 'veto' })">
                {{ 'games.council.hand.proposeVeto' | translate }}
              </button>
            }
          }
        </section>
      } @else if (state.next; as next) {
        <section class="panel" aria-labelledby="next-title">
          <h2 id="next-title" class="panel-title">{{ 'games.council.hand.next' | translate }}</h2>
          @if (!store.covered()) {
            <ol class="list-decimal pl-5">
              @for (decree of next; track $index) {
                <li [class.text-good]="decree === 'light'" [class.text-evil]="decree === 'fog'">
                  {{ game.decreeName(decree) }}
                </li>
              }
            </ol>
            <button
              type="button"
              class="btn btn-primary mt-3 w-full"
              (click)="game.send({ type: 'use' })"
            >
              {{ 'games.council.hand.noted' | translate }}
            </button>
          }
        </section>
      } @else if (state.phase === 'veto' && game.isChair()) {
        <section class="panel" aria-labelledby="veto-title">
          <h2 id="veto-title" class="panel-title">{{ 'games.council.hand.agree' | translate }}</h2>
          <div class="flex gap-2">
            <button
              type="button"
              class="btn flex-1"
              (click)="game.send({ type: 'answer', on: true })"
            >
              {{ 'games.council.hand.dropBoth' | translate }}
            </button>
            <button
              type="button"
              class="btn flex-1"
              (click)="game.send({ type: 'answer', on: false })"
            >
              {{ 'games.council.hand.refuse' | translate }}
            </button>
          </div>
        </section>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Hand {
  protected readonly store = inject(RoomStore);
  protected readonly game = inject(Council);

  private readonly i18n = inject(I18n);
  protected readonly title = computed(() =>
    this.i18n.t(
      this.game.state()?.phase === 'veto'
        ? 'games.council.hand.chairDecides'
        : 'games.council.hand.enactTitle',
    ),
  );

  protected label(decree: Decree, index: number): string {
    return this.i18n.t('games.council.hand.label', {
      n: index + 1,
      decree: this.game.decreeName(decree),
      phase: this.game.state()?.phase === 'discard' ? 'discard' : 'enact',
    });
  }

  protected choose(index: number): void {
    const type = this.game.state()?.phase === 'discard' ? 'discard' : 'enact';
    this.game.send({ type, index });
  }
}
