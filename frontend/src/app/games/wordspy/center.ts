import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { BallotBox } from '../../room/ballot-box';
import { WordspyCommand, WordspyState } from './protocol';

/** The middle of the circle: whose turn it is, the vote and the result. */
@Component({
  selector: 'app-wordspy-center',
  imports: [BallotBox, TranslatePipe],
  template: `
    @if (state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        @if (state.phase) {
          <p class="text-muted text-sm">
            {{
              'games.wordspy.center.round'
                | translate: { round: state.round, theme: i18n.local(state.theme) }
            }}
          </p>
        }
        <h1 class="text-2xl font-bold text-balance sm:text-4xl" aria-live="polite">
          {{ title() }}
        </h1>
        @switch (state.phase) {
          @case ('hints') {
            @if (state.turn === me()) {
              <p class="text-pretty">{{ 'games.wordspy.center.sayWord' | translate }}</p>
              <button type="button" class="btn btn-primary" (click)="send({ type: 'done' })">
                {{ 'games.wordspy.center.said' | translate }}
              </button>
            } @else {
              <p class="text-muted text-pretty">
                {{ 'games.wordspy.center.givesHint' | translate }}
              </p>
            }
          }
          @case ('vote') {
            <app-ballot-box
              [selected]="selected()"
              [candidates]="candidates()"
              [own]="state.vote"
              [canVote]="playing()"
              [voted]="state.voters?.length ?? 0"
              [total]="left().length"
              (cast)="send({ type: 'cast', target: $event })"
            />
          }
          @case ('guess') {
            <p class="text-muted text-pretty">
              {{
                (state.options
                  ? 'games.wordspy.center.guessYou'
                  : 'games.wordspy.center.guessOther'
                ) | translate: { spies: state.spies }
              }}
            </p>
          }
          @default {
            <p class="text-muted text-pretty">{{ summary() }}</p>
          }
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordspyCenter {
  private readonly store = inject(RoomStore);
  protected readonly i18n = inject(I18n);

  readonly selected = input.required<string | null>();

  protected readonly state = computed(() => this.store.game<WordspyState>('wordspy'));
  protected readonly me = computed(() => this.store.state()?.you.id);
  /** Everybody who has not been voted out. */
  protected readonly left = computed(() =>
    this.store
      .players()
      .map((p) => p.id)
      .filter((id) => this.state()?.out[id] === undefined),
  );
  protected readonly playing = computed(() => this.left().includes(this.me() ?? ''));
  protected readonly candidates = computed(() => this.left().filter((id) => id !== this.me()));

  protected readonly title = computed(() => {
    const state = this.state();
    switch (state?.phase) {
      case 'hints':
        return state.turn === this.me()
          ? this.i18n.t('games.wordspy.center.yourTurn')
          : this.store.name(state.turn);
      case 'vote':
        return this.i18n.t('games.wordspy.center.whoIsSpy');
      case 'guess':
        return state.options
          ? this.i18n.t('games.wordspy.center.caughtYou')
          : this.i18n.t('games.wordspy.center.caught', { name: this.store.name(state.caught) });
    }
    switch (state?.winner) {
      case 'group':
        return this.i18n.t('games.wordspy.center.groupWins');
      case 'spies':
        return this.i18n.t(
          state.spies === 1 ? 'games.wordspy.center.spyWins' : 'games.wordspy.center.spiesWin',
        );
    }
    return this.i18n.t('games.wordspy.center.waiting');
  });

  protected readonly summary = computed(() => {
    const state = this.state();
    if (!state?.winner) return this.i18n.t('games.wordspy.center.soon');
    const word = this.i18n.t('games.wordspy.center.word', { word: this.i18n.local(state.word) });
    if (!state.guess) return word;
    if (state.guess.en === state.word?.en) {
      return `${word} ${this.i18n.t('games.wordspy.center.guessed')}`;
    }
    const guess = this.i18n.local(state.guess);
    return `${word} ${this.i18n.t('games.wordspy.center.lastGuess', { guess })}`;
  });

  protected send(command: WordspyCommand): void {
    this.store.play(command);
  }
}
