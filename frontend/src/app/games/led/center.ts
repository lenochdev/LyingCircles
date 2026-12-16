import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Avatar } from '../../room/avatar';
import { BallotBox } from '../../room/ballot-box';
import { Clock } from '../../room/clock';
import { Led } from './led';
import { CHAMBER_PREFIX, DEN_PREFIX, MEETING } from './protocol';
import { handVotes, isCounted, lastBallot, nextSeat } from './votes';

/** The middle of the circle: phase, running vote and what you can do about it. */
@Component({
  selector: 'app-led-center',
  imports: [Avatar, BallotBox, Clock],
  template: `
    @if (led.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        <p
          class="text-muted flex flex-wrap items-center justify-center gap-x-2 text-sm md:hidden"
          [class.max-sm:hidden]="vote() || led.poll()"
        >
          @for (leader of store.leaders(); track leader.id) {
            <app-avatar class="w-8 shrink-0 text-xs sm:w-12" [person]="leader" />
          }
          <span>Spielleitung: {{ leaderNames() }}</span>
        </p>
        <h1 class="text-2xl font-bold sm:text-4xl" aria-live="polite">{{ title() }}</h1>
        @if (vote(); as vote) {
          <p class="text-pretty">
            <strong>{{ vote.by ? store.name(vote.by) : 'Die Spielleitung' }}</strong> will
            <strong>{{ vote.target ? store.name(vote.target) : 'die Spielleitung' }}</strong>
            {{ vote.exile ? 'ins Exil schicken' : led.set()?.words?.banish }}.
          </p>
          @if (turn(); as turn) {
            <p>
              Jetzt zählt: <strong>{{ turn }}</strong>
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
              {{ handUp() ? 'Hand senken' : 'Hand heben' }}
            </button>
          } @else if (led.me()) {
            <p class="text-muted text-sm">
              {{ counted() ? 'Deine Stimme steht fest.' : 'Du stimmst diesmal nicht mit ab.' }}
            </p>
          }
        } @else if (led.poll(); as poll) {
          <p class="text-pretty">
            {{ poll.text || 'Wen wollt ihr ' + led.set()?.words?.banish + '?' }}
          </p>
          @if (led.ownAnswers()) {
            <p class="text-lamp font-semibold">
              {{ poll.voters.length }} von {{ led.voters().length }} haben gewählt
            </p>
            <p class="text-muted text-sm">Die Antworten stehen bei der Frage.</p>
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
            Exil für {{ person.name }} beantragen
          </button>
        } @else if (nominee(); as nominee) {
          <button type="button" class="btn btn-primary" (click)="nominate(nominee.id)">
            {{ nominee.name }} nominieren
          </button>
        } @else {
          <p class="text-muted text-sm text-pretty sm:text-base">{{ hint() }}</p>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Center {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  readonly selected = input<string | null>(null);

  protected readonly vote = this.led.vote;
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
    if (vote.blind && !this.store.isLeader()) {
      return 'Verdeckte Abstimmung: Nur die Spielleitung sieht die Hände.';
    }
    if (nextSeat(vote)) return `Bisher ${vote.votes} von ${vote.needed} nötigen Stimmen`;
    const hands = `${vote.hands.length} von ${vote.needed} nötigen Händen`;
    // Only leaders know who has more or less than one vote.
    const votes = handVotes(vote, (id) => this.led.player(id)?.voteWeight ?? 1);
    return votes === vote.hands.length ? hands : `${hands}, sie zählen ${votes}`;
  });

  private readonly target = computed(() => this.led.player(this.selected() ?? undefined));

  /** The selected person, if you could nominate them right now. */
  protected readonly nominee = computed(() => {
    const state = this.led.state();
    const person = this.target();
    if (!state?.mayNominate || !person || person.traveller) return undefined;
    // In scripts, those who are out can still be the right ones.
    if (!person.alive && !this.led.set()?.botc) return undefined;
    const used = state.nominations.some((n) => !n.exile && n.target === person.id);
    return used ? undefined : person;
  });

  /** The selected person, if you could ask for their exile right now. */
  protected readonly exile = computed(() => {
    const state = this.led.state();
    const person = this.target();
    if (state?.phase !== 'day' || !this.led.byNomination() || !this.led.me()) return undefined;
    if (!person?.traveller || !person.alive) return undefined;
    const used = state.nominations.some((n) => n.exile && n.target === person.id);
    return used ? undefined : person;
  });

  protected readonly leaderNames = computed(() =>
    this.store
      .leaders()
      .map((leader) => leader.name)
      .join(' und '),
  );

  protected readonly title = computed(() => {
    const state = this.led.state();
    switch (state?.phase) {
      case 'night':
        return `Nacht ${state.round}`;
      case 'day':
        return `Tag ${state.round}`;
    }
    return this.store.state()?.stage === 'ended'
      ? `${this.led.set()?.sides[state?.winner ?? 'good']} gewinnt`
      : 'Warteraum';
  });

  protected readonly hint = computed(() => {
    switch (this.led.state()?.phase) {
      case 'night':
        return this.visits() || 'Alle schlafen, jede Person für sich.';
      case 'day':
        return this.dayHint();
    }
    if (this.store.state()?.stage === 'ended') return 'Alle Rollen sind aufgedeckt.';
    return this.led.players().length === 0
      ? 'Noch ist niemand da.'
      : `Gleich geht es los: ${this.led.set()?.name}`;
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

  protected nominate(target: string): void {
    this.led.send({ type: 'nominate', target });
  }

  /** Who is visited: players only learn about where they are themselves. */
  private visits(): string {
    const you = this.store.state()?.you;
    if (you && !you.leads && isGathering(you.space)) {
      return `Ihr seid wach und unter euch: ${this.store.spaceName(you.space)}`;
    }
    const awake = this.led.players().filter((p) => isGathering(p.space));
    if (awake.length) return `Wach sind ${awake.map((p) => p.name).join(', ')}.`;
    return this.store
      .leaders()
      .filter((leader) => leader.space?.startsWith(CHAMBER_PREFIX))
      .map((leader) => {
        const host = leader.space?.slice(CHAMBER_PREFIX.length);
        const who = leader.id === you?.id ? 'Du bist' : `${leader.name} ist`;
        return `${who} bei ${host === you?.id ? 'dir' : this.store.name(host)}.`;
      })
      .join(' ');
  }

  private dayHint(): string {
    const state = this.led.state();
    const banished = this.led.player(state?.executed?.at(-1));
    if (banished) {
      const stays = banished.alive ? ', bleibt aber im Spiel' : '';
      return `${banished.name} wurde ${this.led.set()?.words.banished}${stays}.`;
    }
    const candidate = this.led.player(state?.candidate);
    if (candidate) return `Bisher trifft es ${candidate.name}.`;
    if (state?.candidateSet) return 'Es trifft niemanden.';
    const nomination = state?.nominations.at(-1);
    if (nomination?.blind && !this.store.isLeader()) {
      return 'Wie es ausging, weiß nur die Spielleitung.';
    }
    const last = lastBallot(state?.polls ?? []);
    if (last && !this.led.byNomination()) {
      return last.voters.length ? 'Gleichstand: Es trifft niemanden.' : 'Niemand hat gewählt.';
    }
    if (!state?.nominationsOpen) {
      return state?.talksLocked ? 'Alle bleiben zusammen.' : 'Zeit für Gespräche.';
    }
    if (state.votePolicy?.storytellerOnly) return 'Heute nominiert nur die Spielleitung.';
    return state.mayNominate
      ? 'Nominierungen sind offen. Wähle jemanden im Kreis.'
      : 'Nominierungen sind offen.';
  }
}

/** Whether people wake up together there. */
function isGathering(space: string | undefined): boolean {
  return space === MEETING || (space?.startsWith(DEN_PREFIX) ?? false);
}
