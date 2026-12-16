import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { WordspyCommand, WordspyState } from './protocol';

/** The secret word, or the news that you are a spy. */
@Component({
  selector: 'app-word-card',
  imports: [SecretCard],
  template: `
    @if (state(); as state) {
      @if (state.options; as options) {
        <section class="panel" aria-labelledby="guess-title">
          <h2 id="guess-title" class="panel-title">Welches Wort war es?</h2>
          <div class="grid grid-cols-2 gap-2">
            @for (option of options; track option) {
              <button type="button" class="btn" (click)="guess($index)">{{ option }}</button>
            }
          </div>
        </section>
      } @else if (state.phase) {
        <app-secret-card [title]="state.spy ? 'Deine Rolle' : 'Das geheime Wort'">
          @if (state.spy) {
            <p class="text-evil mt-1 text-2xl font-bold">Du bist Spion</p>
            <p class="mt-2 text-pretty">
              Alle anderen kennen ein Wort zum Thema {{ state.theme }}. Hör gut zu und lass dir
              nichts anmerken.
            </p>
          } @else {
            <p class="mt-1 text-2xl font-bold">{{ state.word }}</p>
            <p class="mt-2 text-pretty">
              {{
                state.spies === 1
                  ? 'Eine Person kennt dieses Wort nicht.'
                  : state.spies + ' Personen kennen dieses Wort nicht.'
              }}
              Finde heraus, wer.
            </p>
          }
        </app-secret-card>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordCard {
  private readonly store = inject(RoomStore);

  protected readonly state = computed(() => this.store.game<WordspyState>('wordspy'));

  protected guess(index: number): void {
    const command: WordspyCommand = { type: 'guess', index };
    this.store.play(command);
  }
}
