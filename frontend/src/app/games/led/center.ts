import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { BallotBox } from '../../room/ballot-box';
import { Clock } from '../../room/clock';
import { Led } from './led';
import { DEN_PREFIX } from './protocol';
import { isCounted, lastBallot, nextSeat } from './votes';

/** A piece of a sentence, of which the names are bold. */
interface Part {
  text: string;
  strong?: boolean;
}

const bold = (text: string): Part => ({ text, strong: true });

/** Stand for the names in a proposal while it is filled in. */
const BY = '\uE001';
const TARGET = '\uE002';

/** The middle of the circle: phase, running vote and what you can do about it. */
@Component({
  selector: 'app-led-center',
  imports: [BallotBox, Clock, ReactiveFormsModule, TranslatePipe],
  template: `
    @if (led.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        <h1 class="text-2xl font-bold sm:text-4xl" aria-live="polite">{{ title() }}</h1>
        @if (vote(); as vote) {
          <p class="text-pretty">
            @for (part of proposal(); track $index) {
              @if (part.strong) {
                <strong>{{ part.text }}</strong>
              } @else {
                <span>{{ part.text }}</span>
              }
            }
          </p>
          @if (!vote.open) {
            <p class="text-lamp text-lg font-bold text-pretty sm:text-xl">{{ count() }}</p>
            @if (verdict(); as verdict) {
              <p class="text-pretty">{{ verdict }}</p>
            }
          } @else {
            @if (led.countdown(); as count) {
              <!-- A new element for every number, so that each comes in on its own. -->
              @for (n of [count]; track n) {
                <p class="countdown text-lamp text-5xl font-bold tabular-nums" role="timer">
                  {{ n }}
                </p>
              }
            } @else if (turn(); as turn) {
              <p>
                {{ 'games.led.center.counting' | translate }} <strong>{{ turn }}</strong>
                <!-- Every seat gets a clock of its own, even if it has as much time as the last. -->
                @for (seat of [vote.locked]; track seat) {
                  @if (vote.left; as left) {
                    <app-clock class="ml-1" [left]="left" [warnAt]="0" />
                  }
                }
              </p>
            }
            <p class="text-lamp font-semibold text-pretty">{{ count() }}</p>
            @if (state.mayVote) {
              <button
                type="button"
                class="btn btn-primary"
                [attr.aria-pressed]="handUp()"
                (click)="raise()"
              >
                {{ (handUp() ? 'games.led.center.lower' : 'games.led.center.raise') | translate }}
              </button>
            } @else if (led.me()) {
              <p class="text-muted text-sm">
                {{
                  (counted() ? 'games.led.center.final' : 'games.led.center.notVoting') | translate
                }}
              </p>
            }
          }
        } @else if (led.poll(); as poll) {
          <p class="text-pretty">
            {{
              poll.text ||
                ('games.led.center.whom' | translate: { banish: led.words()?.banish ?? '' })
            }}
          </p>
          @if (led.ownAnswers()) {
            <p class="text-lamp font-semibold">
              {{
                'games.led.center.haveVoted'
                  | translate: { voted: poll.voters.length, all: led.voters().length }
              }}
            </p>
            <p class="text-muted text-sm">{{ 'games.led.center.answers' | translate }}</p>
          } @else {
            <app-ballot-box
              [selected]="selected()"
              [candidates]="poll.options ?? led.alive()"
              [own]="poll.votes[led.me()?.id ?? '']"
              [canVote]="state.mayVote ?? false"
              [voted]="poll.voters.length"
              [total]="led.voters().length"
              (cast)="cast($event)"
            />
          }
        } @else if (exile(); as person) {
          <button type="button" class="btn btn-primary" (click)="callExile(person.id)">
            {{ 'games.led.center.callExile' | translate: { name: person.name } }}
          </button>
        } @else if (nominee(); as nominee) {
          <form class="flex flex-col items-center gap-2" (submit)="nominate($event, nominee.id)">
            <select
              class="field w-auto"
              [formControl]="by"
              [attr.aria-label]="'games.led.center.nominator' | translate: { name: nominee.name }"
            >
              <option value="" disabled>{{ 'games.led.center.whoNominates' | translate }}</option>
              @for (person of nominators(); track person.id) {
                <option [value]="person.id">{{ person.label }}</option>
              }
            </select>
            <button class="btn btn-primary" [disabled]="!nominator()">
              {{ 'games.led.center.nominate' | translate: { name: nominee.name } }}
            </button>
            @if (nominatedBefore()) {
              <p class="text-muted text-sm text-pretty">
                {{ 'games.led.center.nominatedBefore' | translate: { name: nominee.name } }}
              </p>
            }
          </form>
        } @else {
          <p class="text-muted text-sm text-pretty sm:text-base">{{ hint() }}</p>
          @if (needed(); as needed) {
            <p class="text-muted text-sm text-pretty">{{ needed }}</p>
          }
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Center {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  readonly selected = input<string | null>(null);

  /**
   * The vote going on, or for a moment the one that is over, with its result. A game
   * master who has chosen the next to nominate does not have to wait for it.
   */
  protected readonly vote = computed(() => {
    const vote = this.led.shownVote();
    return vote && (vote.open || !this.nominee()) ? vote : undefined;
  });
  /** Who wants to send whom away. */
  protected readonly proposal = computed(() => {
    const vote = this.vote();
    if (!vote) return [];
    const by = vote.by ? this.store.name(vote.by) : this.i18n.t('games.led.center.leader');
    const target = vote.target
      ? this.store.name(vote.target)
      : this.i18n.t('games.led.center.leaderObject');
    const text = this.i18n.t('games.led.center.proposal', {
      by: BY,
      target: TARGET,
      exile: vote.exile ? 'yes' : 'no',
      banish: this.led.words()?.banish ?? '',
    });
    return text
      .split(/([\uE001\uE002])/)
      .filter(Boolean)
      .map((piece): Part =>
        piece === BY ? bold(by) : piece === TARGET ? bold(target) : { text: piece },
      );
  });
  protected readonly handUp = computed(
    () => this.vote()?.hands.includes(this.store.state()?.you.id ?? '') ?? false,
  );
  protected readonly counted = computed(() => {
    const vote = this.vote();
    return vote !== undefined && isCounted(vote, this.store.state()?.you.id ?? '');
  });
  /** Who is counted next, if it goes one after another. */
  protected readonly turn = computed(() => {
    const vote = this.vote();
    const next = vote && nextSeat(vote);
    return next && this.store.name(next);
  });

  protected readonly count = computed(() => {
    const vote = this.vote();
    if (!vote) return '';
    const secret = vote.blind && !this.store.seesAll();
    if (!vote.open) {
      return secret
        ? this.i18n.t('games.led.center.secretResult')
        : this.i18n.t('games.led.center.result', { votes: vote.votes, needed: vote.needed });
    }
    if (secret) return this.i18n.t('games.led.center.blind');
    if (nextSeat(vote)) {
      return this.i18n.t('games.led.center.votesSoFar', { votes: vote.votes, needed: vote.needed });
    }
    // Markers can change what a hand is worth until its seat is counted, so only
    // those who see everything learn what the hands would come to now.
    if (!this.store.seesAll()) {
      return this.i18n.t('games.led.center.needed', { needed: vote.needed });
    }
    const hands = this.i18n.t('games.led.center.hands', {
      hands: vote.hands.length,
      needed: vote.needed,
    });
    const votes = vote.expected ?? vote.hands.length;
    return votes === vote.hands.length
      ? hands
      : this.i18n.t('games.led.center.worth', { hands, votes });
  });

  /** What the game masters made of the nomination, or that they have yet to decide. */
  protected readonly verdict = computed(() => {
    const vote = this.vote();
    const state = this.led.state();
    if (!vote || vote.open || vote.exile) return '';
    switch (vote.verdict) {
      case 'judging':
        return this.i18n.t('games.led.center.judging');
      case 'rejected':
        return this.i18n.t('games.led.center.rejected');
      case 'accepted':
        if (state?.candidate === vote.target) {
          return this.i18n.t('games.led.center.doomed', {
            name: this.store.name(vote.target),
            banished: this.led.words()?.banished ?? '',
          });
        }
        return state?.tied ? this.i18n.t('games.led.center.tie') : '';
    }
    return '';
  });

  /** How many votes the next nomination needs, for everybody to see. */
  protected readonly needed = computed(() => {
    const state = this.led.state();
    if (state?.phase !== 'day' || !this.led.byNomination()) return '';
    if (state.executed?.length) return '';
    return this.i18n.t('games.led.center.nextNeeded', { needed: state.votesNeeded });
  });

  private readonly target = computed(() => this.led.player(this.selected() ?? undefined));

  /**
   * The selected person, if a game master could nominate them right now. Only
   * game masters nominate, on behalf of the player who tells them whom.
   */
  protected readonly nominee = computed(() => {
    const state = this.led.state();
    const person = this.led.nominee(this.selected() ?? undefined);
    if (!this.store.isLeader() || state?.phase !== 'day' || !this.led.byNomination()) {
      return undefined;
    }
    // The next nomination waits until the last is accepted or rejected.
    if (this.led.judging()) return undefined;
    if (!person || person.traveller) return undefined;
    // With nominateDead, those who are out can still be the right ones.
    if (!person.alive && !state.rules.nominateDead) return undefined;
    return person;
  });
  /** Whether the one to nominate was nominated today already: the game does not stop it. */
  protected readonly nominatedBefore = computed(() => {
    const id = this.nominee()?.id;
    return !!id && !!this.led.state()?.nominations.some((n) => !n.exile && n.target === id);
  });

  /**
   * Those on whose behalf a nomination can be opened today: everybody. Who is out
   * and who has nominated today already says so, for the game masters to decide.
   */
  protected readonly nominators = computed(() => {
    const state = this.led.state();
    const done = new Set(state?.nominations.filter((n) => !n.exile).map((n) => n.by));
    return (state?.nominators ?? []).flatMap((id) => {
      const person = this.led.player(id);
      if (!person) return [];
      const label = this.i18n.t('games.led.center.nominatorLabel', {
        name: person.name,
        dead: person.alive ? 'no' : 'yes',
        done: done.has(id) ? 'yes' : 'no',
      });
      return [{ id, label }];
    });
  });
  protected readonly by = new FormControl('', { nonNullable: true });
  protected readonly nominator = toSignal(this.by.valueChanges, { initialValue: '' });

  constructor() {
    let lastNominee: string | undefined;
    effect(() => {
      const nomineeId = this.nominee()?.id;
      const eligible = this.nominators();
      if (nomineeId !== lastNominee) {
        lastNominee = nomineeId;
        if (this.by.value) this.by.reset();
        return;
      }
      if (this.by.value && !eligible.some((person) => person.id === this.by.value)) {
        this.by.reset();
      }
    });
  }

  /** The selected person, if you could ask for their exile right now. */
  protected readonly exile = computed(() => {
    const state = this.led.state();
    const person = this.target();
    if (state?.phase !== 'day' || !this.led.byNomination() || !this.led.me()) return undefined;
    if (!person?.traveller || !person.alive) return undefined;
    const used = state.nominations.some((n) => n.exile && n.target === person.id);
    return used ? undefined : person;
  });

  protected readonly title = computed(() => {
    const state = this.led.state();
    switch (state?.phase) {
      case 'night':
        return this.i18n.t('games.led.center.night', { round: state.round });
      case 'day':
        return this.i18n.t('games.led.center.day', { round: state.round });
    }
    if (this.led.unveiling()) return this.i18n.t('games.led.center.unveiling');
    return this.led.done()
      ? this.i18n.t('games.led.center.wins', { side: this.led.sideName(state?.winner ?? 'good') })
      : this.i18n.t('games.led.center.lobby');
  });

  protected readonly hint = computed(() => {
    switch (this.led.state()?.phase) {
      case 'night':
        return this.awake() || this.i18n.t('games.led.center.asleep');
      case 'day':
        return this.dayHint();
    }
    if (this.led.unveiling()) {
      if (this.store.isLeader()) return this.i18n.t('games.led.center.unveilLeader');
      return this.i18n.t('games.led.center.unveilingHint', {
        shown: this.led.state()?.unveiled?.length ?? 0,
        all: this.led.players().length,
      });
    }
    if (this.led.aftermath())
      return this.i18n.t(
        this.store.isLeader() ? 'games.led.center.aftermathLeader' : 'games.led.center.aftermath',
      );
    if (this.store.state()?.stage === 'ended') return this.i18n.t('games.led.center.revealed');
    return this.led.players().length === 0
      ? this.i18n.t('games.led.center.nobody')
      : this.i18n.t('games.led.center.soon', { name: this.i18n.character(this.led.set()?.name) });
  });

  protected raise(): void {
    this.led.send({ type: 'raiseHand', on: !this.handUp() });
  }

  protected cast(target: string): void {
    this.led.send({ type: 'cast', target });
  }

  protected callExile(target: string): void {
    this.led.send({ type: 'callExile', target });
  }

  protected nominate(event: Event, target: string): void {
    event.preventDefault();
    const by = this.by.value;
    if (!by || !this.nominators().some((person) => person.id === by)) return;
    this.led.send({ type: 'nominate', by, target });
    this.by.reset();
  }

  /**
   * Who is awake in a den: players only learn about where they are themselves.
   */
  private awake(): string {
    const you = this.store.state()?.you;
    if (you && !you.leads && isDen(you.space)) {
      return this.i18n.t('games.led.center.together', { space: this.store.spaceName(you.space) });
    }
    const awake = this.led.players().filter((p) => isDen(p.space));
    return awake.length
      ? this.i18n.t('games.led.center.awake', { names: awake.map((p) => p.name).join(', ') })
      : '';
  }

  private dayHint(): string {
    const state = this.led.state();
    const banished = this.led.nominee(state?.executed?.at(-1));
    if (banished) {
      return this.i18n.t('games.led.center.banished', {
        name: banished.name,
        banished: this.led.words()?.banished ?? '',
        stays: banished.alive ? 'yes' : 'no',
      });
    }
    const candidate = this.led.nominee(state?.candidate);
    if (candidate) return this.i18n.t('games.led.center.candidate', { name: candidate.name });
    if (state?.candidateSet) return this.i18n.t('games.led.center.noCandidate');
    if (state?.tied) return this.i18n.t('games.led.center.tie');
    if (state?.nominations.some((n) => !n.open && !n.exile && n.blind) && !this.store.seesAll()) {
      return this.i18n.t('games.led.center.secret');
    }
    const last = lastBallot(state?.polls ?? []);
    if (last && !this.led.byNomination()) {
      return this.i18n.t(last.voters.length ? 'games.led.center.tie' : 'games.led.center.noVotes');
    }
    if (state?.talksLocked) return this.i18n.t('games.led.center.stayTogether');
    if (!this.led.byNomination()) return this.i18n.t('games.led.center.talk');
    return this.i18n.t(
      this.store.isLeader() ? 'games.led.center.openPick' : 'games.led.center.open',
    );
  }
}

/** Whether a group wakes up together there. */
function isDen(space: string | undefined): boolean {
  return space?.startsWith(DEN_PREFIX) ?? false;
}
