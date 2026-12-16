import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { BallotBox } from '../../room/ballot-box';
import { WordspyCommand, WordspyState } from './protocol';

/** The middle of the circle: whose turn it is, the vote and the result. */
@Component({
  selector: 'app-wordspy-center',
  imports: [BallotBox],
  template: `
    @if (state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        @if (state.phase) {
          <p class="text-muted text-sm">Runde {{ state.round }}, Thema {{ state.theme }}</p>
        }
        <h1 class="text-2xl font-bold text-balance sm:text-4xl" aria-live="polite">
          {{ title() }}
        </h1>
        @switch (state.phase) {
          @case ('hints') {
            @if (state.turn === me()) {
              <p class="text-pretty">Sag ein Wort, das passt.</p>
              <button type="button" class="btn btn-primary" (click)="send({ type: 'done' })">
                Gesagt
              </button>
            } @else {
              <p class="text-muted text-pretty">gibt einen Hinweis.</p>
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
                state.options
                  ? 'Errate das Wort, dann gewinnt ihr Spione doch noch.'
                  : 'und darf jetzt noch das Wort erraten.'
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
        return state.turn === this.me() ? 'Du bist dran' : this.store.name(state.turn);
      case 'vote':
        return 'Wer ist Spion?';
      case 'guess':
        return state.options
          ? 'Du bist aufgeflogen'
          : `${this.store.name(state.caught)} ist aufgeflogen`;
    }
    switch (state?.winner) {
      case 'group':
        return 'Die Gruppe gewinnt';
      case 'spies':
        return state.spies === 1 ? 'Der Spion gewinnt' : 'Die Spione gewinnen';
    }
    return 'Warteraum';
  });

  protected readonly summary = computed(() => {
    const state = this.state();
    if (!state?.winner) return 'Gleich geht es los: Wortspion';
    const word = `Das Wort war „${state.word}“.`;
    if (!state.guess) return word;
    return state.guess === state.word
      ? `${word} Es wurde erraten.`
      : `${word} Geraten wurde zuletzt „${state.guess}“.`;
  });

  protected send(command: WordspyCommand): void {
    this.store.play(command);
  }
}
