import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { WordspyCommand, WordspyState } from './protocol';

/** The secret word, or the news that you are a spy. */
@Component({
  selector: 'app-word-card',
  imports: [LocalPipe, SecretCard, TranslatePipe],
  template: `
    @if (state(); as state) {
      @if (options(); as options) {
        <section class="panel" aria-labelledby="guess-title">
          <h2 id="guess-title" class="panel-title">
            {{ 'games.wordspy.wordCard.which' | translate }}
          </h2>
          <div class="grid grid-cols-2 gap-2">
            @for (option of options; track option.index) {
              <button type="button" class="btn" (click)="guess(option.index)">
                {{ option.word }}
              </button>
            }
          </div>
        </section>
      } @else if (state.phase && (state.spy || state.word)) {
        <app-secret-card
          [title]="
            (state.spy ? 'games.wordspy.wordCard.role' : 'games.wordspy.wordCard.secret')
              | translate
          "
        >
          @if (state.spy) {
            <p class="text-evil mt-1 text-2xl font-bold">
              {{ 'games.wordspy.wordCard.spy' | translate }}
            </p>
            <p class="mt-2 text-pretty">
              {{ 'games.wordspy.wordCard.spyHint' | translate: { theme: i18n.local(state.theme) } }}
            </p>
          } @else {
            <p class="mt-1 text-2xl font-bold">{{ state.word | local }}</p>
            <p class="mt-2 text-pretty">
              {{ 'games.wordspy.wordCard.others' | translate: { spies: state.spies } }}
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
  protected readonly i18n = inject(I18n);

  protected readonly state = computed(() => this.store.game<WordspyState>('wordspy'));
  /** The words to guess from, in alphabetical order of the own language. */
  protected readonly options = computed(() => {
    const options = this.state()?.options;
    const lang = this.i18n.lang();
    return options
      ?.map((word, index) => ({ index, word: this.i18n.local(word) }))
      .sort((a, b) => a.word.localeCompare(b.word, lang));
  });

  protected guess(index: number): void {
    const command: WordspyCommand = { type: 'guess', index };
    this.store.play(command);
  }
}
