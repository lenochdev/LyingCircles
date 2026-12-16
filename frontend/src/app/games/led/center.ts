import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Avatar } from '../../room/avatar';
import { Led } from './led';
import { CHAMBER_PREFIX, DEN_PREFIX } from './protocol';

/** The middle of the circle: phase, running vote and what you can do about it. */
@Component({
  selector: 'app-led-center',
  imports: [Avatar],
  template: `
    @if (led.state(); as state) {
      <div class="flex flex-col items-center gap-2 text-center">
        <p
          class="text-muted flex items-center gap-2 text-sm"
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
            <strong>{{ store.name(vote.by) }}</strong> will
            <strong>{{ store.name(vote.target) }}</strong> {{ led.set()?.words?.banish }}.
          </p>
          <p class="text-lamp font-semibold">
            {{ vote.hands.length }} von {{ state.votesNeeded }} nötigen Händen
          </p>
          @if (canVote()) {
            <button
              type="button"
              class="btn btn-primary"
              [attr.aria-pressed]="handUp()"
              (click)="raise()"
            >
              {{ handUp() ? 'Hand senken' : 'Hand heben' }}
            </button>
          }
        } @else if (led.poll(); as poll) {
          <p class="text-pretty">Wen wollt ihr {{ led.set()?.words?.banish }}?</p>
          <p class="text-lamp font-semibold">
            {{ poll.voters.length }} von {{ led.voters().length }} haben gewählt
          </p>
          @if (canVote()) {
            @if (choice(); as choice) {
              <button type="button" class="btn btn-primary" (click)="cast(choice.id)">
                Für {{ choice.name }} stimmen
              </button>
            } @else if (poll.votes[led.me()?.id ?? '']; as own) {
              <p>Du stimmst für {{ store.name(own) }}.</p>
              <button type="button" class="btn" (click)="cast('')">Stimme zurückziehen</button>
            } @else {
              <p class="text-muted text-sm">Wähle jemanden im Kreis.</p>
            }
          }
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
  protected readonly canVote = computed(() => {
    const me = this.led.me();
    return me !== undefined && (me.alive || me.ghostVotes > 0);
  });

  /** The selected person, if you could nominate them right now. */
  protected readonly nominee = computed(() => {
    const state = this.led.state();
    const me = this.led.me();
    const person = this.led.player(this.selected() ?? undefined);
    if (!state?.nominationsOpen || !me?.alive || !person?.alive) return undefined;
    const used = state.nominations.some((n) => n.by === me.id || n.target === person.id);
    return used ? undefined : person;
  });

  /** The selected person, if you could vote for them and have not done so. */
  protected readonly choice = computed(() => {
    const person = this.led.player(this.selected() ?? undefined);
    const own = this.led.poll()?.votes[this.led.me()?.id ?? ''];
    return person?.alive && person.id !== own ? person : undefined;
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

  protected nominate(target: string): void {
    this.led.send({ type: 'nominate', target });
  }

  /** Who is visited: players only learn about where they are themselves. */
  private visits(): string {
    const you = this.store.state()?.you;
    if (you && !you.leads && you.space.startsWith(DEN_PREFIX)) {
      return `Ihr seid wach und unter euch: ${this.store.spaceName(you.space)}`;
    }
    const awake = this.led.players().filter((p) => p.space?.startsWith(DEN_PREFIX));
    if (you?.leads && awake.length) {
      return `Wach sind ${awake.map((p) => p.name).join(', ')}.`;
    }
    return this.store
      .leaders()
      .filter((leader) => leader.space?.startsWith(CHAMBER_PREFIX))
      .map((leader) => {
        if (!you?.leads) return `${leader.name} ist bei dir.`;
        const who = leader.id === you.id ? 'Du bist' : `${leader.name} ist`;
        return `${who} bei ${this.store.name(leader.space?.slice(CHAMBER_PREFIX.length))}.`;
      })
      .join(' ');
  }

  private dayHint(): string {
    const state = this.led.state();
    const candidate = this.led.player(state?.candidate);
    if (candidate) {
      return candidate.alive
        ? `Bisher trifft es ${candidate.name}.`
        : `${candidate.name} wurde ${this.led.set()?.words.banished}.`;
    }
    const last = state?.polls.at(-1);
    if (last) {
      return last.voters.length ? 'Gleichstand: Es trifft niemanden.' : 'Niemand hat gewählt.';
    }
    if (!state?.nominationsOpen) return 'Zeit für Gespräche.';
    return this.store.isLeader()
      ? 'Nominierungen sind offen.'
      : 'Nominierungen sind offen. Wähle jemanden im Kreis.';
  }
}
