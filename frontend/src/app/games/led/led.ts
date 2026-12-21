import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Arg, I18n, Text } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { TokenFace, Tone } from '../../room/role-token';
import {
  CHAMBER_PREFIX,
  LedCommand,
  LedState,
  Marker,
  Message,
  Nomination,
  Nominee,
  Player,
  Role,
  RoleGroup,
  RoleSet,
  Side,
  Words,
} from './protocol';
import { hasOwnAnswers } from './votes';

/** Stands for a word of the set while a message is filled in. */
const WORD = '\uE000';

/** How long the circle still shows a vote after it is over, in milliseconds. */
export const VOTE_LINGERS = 6000;

/** Whether two nominations are the same, at different times. */
function same(a: Nomination, b: Nomination): boolean {
  return a.by === b.by && a.target === b.target && !!a.exile === !!b.exile;
}

/** For words of the set at the start of a sentence or button. */
export function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What things are called in the world of the set, in the language of the page. */
export type LocalWords = { [K in keyof Words]: Words[K] extends Text[] ? string[] : string };

/** What the views of a led game share. */
@Injectable()
export class Led {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  readonly state = computed(() => this.store.game<LedState>('led'));
  readonly set = computed(() => this.store.content() as RoleSet | null);
  readonly words = computed((): LocalWords | undefined => {
    const words = this.set()?.words;
    if (!words) return undefined;
    const local = (text: Text) => this.i18n.character(text);
    return {
      hall: local(words.hall),
      rooms: words.rooms.map(local),
      chamber: local(words.chamber),
      alive: local(words.alive),
      dead: local(words.dead),
      kill: local(words.kill),
      revive: local(words.revive),
      banish: local(words.banish),
      banished: local(words.banished),
    };
  });
  readonly players = computed<Player[]>(() => {
    const fates = this.state()?.players ?? {};
    return this.store
      .players()
      .map((person) => ({ ...person, ...(fates[person.id] ?? { alive: true, ghostVotes: 0 }) }));
  });
  readonly me = computed(() => this.player(this.store.state()?.you.id));
  readonly vote = computed(() => this.state()?.nominations.find((n) => n.open));
  /** The nomination the game masters have yet to accept or reject. */
  readonly judging = computed(() => this.state()?.nominations.find((n) => n.verdict === 'judging'));
  /**
   * Who goes at the end of the day, if the votes or the game masters have decided
   * on somebody, as long as it has not happened yet.
   */
  readonly doomed = computed(() => {
    const state = this.state();
    return state?.phase === 'day' && !state.executed?.length ? state.candidate : undefined;
  });
  /**
   * The vote going on, or for a few seconds the one that has just ended, so that
   * everybody sees how it came out: the last hand is counted as it ends. A
   * nomination stays until the game masters have accepted or rejected it.
   */
  readonly shownVote = signal<Nomination | undefined>(undefined);
  /**
   * Whether the hand of the clock counted the last seat of the vote shown, the one
   * of whoever was nominated, where it started: then it goes all the way round.
   */
  readonly roundDone = signal(false);
  /** While everybody counts down before the hands of a vote are counted: 3, 2, 1; else 0. */
  readonly countdown = signal(0);
  /**
   * Counts up whenever you are handed your role while the page is open, so that
   * your token can draw attention to it. Not when the page loads.
   */
  readonly dealt = signal(0);
  /** The same for the leaders, for every player who is handed a role. */
  readonly dealtTo = signal<Readonly<Record<string, number>>>({});
  /**
   * Counts up for somebody whenever they are banished while the page is open, so
   * that their seat can show it. Not when the page loads.
   */
  readonly banishedNow = signal<Readonly<Record<string, number>>>({});
  readonly poll = computed(() => this.state()?.polls.find((p) => p.open));
  /** Whether the poll has answers that are not people. */
  readonly ownAnswers = computed(() =>
    hasOwnAnswers(this.poll(), (id) => this.store.person(id) !== undefined),
  );
  readonly alive = computed(() =>
    this.players()
      .filter((p) => p.alive)
      .map((p) => p.id),
  );
  /** Who may take part when everybody votes at the same time. */
  readonly voters = computed(() =>
    this.players().filter((p) => p.alive || p.ghostVotes > 0 || this.poll()?.allowDead),
  );
  readonly byNomination = computed(() => this.state()?.rules.vote === 'nominations');
  /** What changes how the game is set up, which everybody sees. */
  readonly modifiers = computed(() => this.state()?.modifiers ?? []);
  /** Whether game masters may change the roles dealt at random before the start. */
  readonly byHand = computed(() => this.modifiers().includes('byHand'));
  /** The modifiers that global roles in play switch on, and those switched on by themselves. */
  readonly globalModifiers = computed(
    () => new Set(this.globals().flatMap((role) => role.modifiers ?? [])),
  );
  readonly ownModifiers = computed(() =>
    this.modifiers().filter((id) => !this.globalModifiers().has(id)),
  );
  readonly running = computed(() => this.state()?.phase !== undefined);
  /**
   * Whether the leaders still uncover the roles after the end. Until all are
   * uncovered, nobody else learns who has won.
   */
  readonly unveiling = computed(
    () => this.store.state()?.stage === 'ended' && !!this.state()?.unveiling,
  );
  /** Whether the game is over and everything is known, also back in the lobby. */
  readonly over = computed(
    () => (this.store.state()?.stage === 'ended' && !this.state()?.unveiling) || this.aftermath(),
  );
  /** Whether the last game is still on view in the lobby, see LedState.aftermath. */
  readonly aftermath = computed(
    () => this.store.state()?.stage === 'lobby' && !!this.state()?.aftermath,
  );
  /** Whether the game has ended, in the lobby too while it is still on view. */
  readonly done = computed(() => this.store.state()?.stage === 'ended' || this.aftermath());

  /** The groups of the set with their roles. */
  readonly groups = computed(() =>
    (this.set()?.groups ?? []).map((group) => ({
      ...group,
      roles: this.set()?.roles.filter((role) => role.group === group.id) ?? [],
    })),
  );
  /** Those groups with roles that people can have. */
  readonly playable = computed(() =>
    this.groups().filter((group) => group.kind !== 'global' && group.roles.length > 0),
  );

  /** Active roles that belong to nobody. */
  readonly globals = computed(() => this.known(this.state()?.globals));
  /** Roles nobody has, as the leaders have noted them down. */
  readonly bluffs = computed(() => this.known(this.state()?.bluffs));

  private readonly roles = computed(
    () => new Map((this.set()?.roles ?? []).map((role) => [role.id, role])),
  );

  /**
   * When the newest message between a player and the leaders on the screen was written.
   * Not how many there were: the oldest go when there are many, and after a while.
   */
  private readonly seen = signal<ReadonlyMap<string, number>>(new Map());
  private readonly stage = computed(() => this.store.state()?.stage);

  constructor() {
    // Every game starts without messages.
    effect(() => {
      if (this.stage() === 'running') this.seen.set(new Map());
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    inject(DestroyRef).onDestroy(stop);
    effect(() => {
      const open = this.vote() ?? this.judging();
      const last = this.state()?.nominations.at(-1);
      untracked(() => {
        const shown = this.shownVote();
        if (open) {
          stop();
          this.roundDone.set(false);
          this.shownVote.set(open);
        } else if (shown && last && !last.open && same(shown, last)) {
          // Ended just now, as the hand reached the last seat.
          if (shown.open) {
            const seats = shown.order?.length ?? 0;
            const counted = shown.locked ?? 0;
            this.roundDone.set(
              !!this.state()?.rules.clockwise &&
                seats > 0 &&
                counted === seats - 1 &&
                (counted > 0 || !!shown.running),
            );
          }
          this.shownVote.set(last);
          timer ??= setTimeout(() => {
            timer = undefined;
            this.shownVote.set(undefined);
          }, VOTE_LINGERS);
        } else {
          stop();
          this.shownVote.set(undefined);
        }
      });
    });
    // The countdown goes on by itself between two messages of the server.
    let ticker: ReturnType<typeof setInterval> | undefined;
    const still = () => {
      clearInterval(ticker);
      ticker = undefined;
    };
    inject(DestroyRef).onDestroy(still);
    effect(() => {
      const ms = this.vote()?.countdown ?? 0;
      untracked(() => {
        still();
        const end = performance.now() + ms;
        const update = () => {
          const left = end - performance.now();
          this.countdown.set(Math.max(0, Math.ceil(left / 1000)));
          if (left <= 0) still();
        };
        update();
        if (ms > 0) ticker = setInterval(update, 100);
      });
    });
    let dealt: number | undefined;
    let dealtTo = new Map<string, number>();
    effect(() => {
      const state = this.state();
      if (!state) return;
      const now = state.dealt ?? 0;
      if (dealt !== undefined && now > dealt) untracked(() => this.dealt.update((n) => n + 1));
      dealt = now;
      // Who is handed a role now, of those whose count was known before.
      const seen = new Map<string, number>();
      const handed: string[] = [];
      for (const [id, player] of Object.entries(state.players)) {
        const count = player.dealt ?? 0;
        const before = dealtTo.get(id);
        if (before !== undefined && count > before) handed.push(id);
        seen.set(id, count);
      }
      dealtTo = seen;
      if (handed.length) {
        untracked(() =>
          this.dealtTo.update((counts) => {
            const next = { ...counts };
            for (const id of handed) next[id] = (next[id] ?? 0) + 1;
            return next;
          }),
        );
      }
    });
    let executed: ReadonlySet<string> | undefined;
    effect(() => {
      const state = this.state();
      if (!state) return;
      const now = new Set(state.executed ?? []);
      const was = executed;
      executed = now;
      const fresh = was ? [...now].filter((id) => !was.has(id)) : [];
      if (!fresh.length) return;
      untracked(() =>
        this.banishedNow.update((counts) => {
          const next = { ...counts };
          for (const id of fresh) next[id] = (next[id] ?? 0) + 1;
          return next;
        }),
      );
    });
  }

  /** What a player and the leaders have written to each other. */
  messages(player: string): Message[] {
    const messages = this.store.isLeader() ? this.player(player)?.messages : this.state()?.messages;
    return messages ?? [];
  }

  /** The messages you have not read. An answer means that all before it were. */
  unread(player: string): number {
    const leads = this.store.isLeader();
    const seen = this.seen().get(player) ?? 0;
    let count = 0;
    for (const message of this.messages(player)) {
      if ((message.from === player) !== leads) count = 0;
      else if (message.at > seen) count++;
    }
    return count;
  }

  markRead(player: string): void {
    const last = this.messages(player).at(-1)?.at ?? 0;
    if ((this.seen().get(player) ?? 0) < last) {
      this.seen.update((seen) => new Map(seen).set(player, last));
    }
  }

  send(command: LedCommand): void {
    this.store.play(command);
  }

  player(id: string | undefined): Player | undefined {
    return this.players().find((p) => p.id === id);
  }

  /** A player, or a game master who can be nominated. Game masters do not die. */
  nominee(id: string | undefined): Nominee | undefined {
    const player = this.player(id);
    if (player || !this.state()?.leadersNominable) return player;
    const leader = this.store.leaders().find((person) => person.id === id);
    return leader && { ...leader, alive: true };
  }

  role(id: string | undefined): Role | undefined {
    return id === undefined ? undefined : this.roles().get(id);
  }

  /** The name of a role in the language of the page, or nothing if there is none. */
  roleName(id: string | undefined): string | undefined {
    const role = this.role(id);
    return role && this.i18n.character(role.name);
  }

  private known(ids: string[] = []): Role[] {
    return ids.map((id) => this.role(id)).filter((role) => role !== undefined);
  }

  /** The text of a marker, with how it changes a hand, such as "×3". */
  markerText(marker: Marker): string {
    const role = this.roleName(marker.role);
    const text = role ? `${role}: ${marker.text}` : marker.text;
    return marker.votes === undefined ? text : `${text} (×${marker.votes})`;
  }

  /** The side a role belongs to, if it always does. */
  roleSide(role: Role | undefined): Side | undefined {
    return this.groupOf(role)?.side;
  }

  /**
   * How the tokens of a role and its reminders look: in the color of the side, with
   * its icon, or with the picture its set links for that side.
   */
  look(role: Role | undefined, side = this.roleSide(role)): TokenFace & { tone?: Tone } {
    if (!role) return {};
    const other = side !== undefined && side !== this.roleSide(role);
    return { tone: side, icon: role.icon, image: role.image?.[other ? 1 : 0] ?? role.image?.[0] };
  }

  roleKind(id: string): RoleGroup['kind'] {
    return this.groupOf(this.role(id))?.kind;
  }

  private groupOf(role: Role | undefined): RoleGroup | undefined {
    return this.set()?.groups.find((group) => group.id === role?.group);
  }

  sideName(side: Side | undefined): string {
    return side ? this.i18n.character(this.set()?.sides[side]) : '';
  }

  /**
   * The message key with a word of the set filled in as {name}. At the start of the message it
   * gets a capital letter, as in “Banish Ann”.
   */
  withWord(key: string, name: string, word: string, args?: Readonly<Record<string, Arg>>): string {
    const text = this.i18n.t(key, { ...args, [name]: WORD });
    return (text.startsWith(WORD) ? upperFirst(word) + text.slice(WORD.length) : text).replaceAll(
      WORD,
      word,
    );
  }

  /** The name of a person, or the answer itself if it is something else. */
  answer(option: string): string {
    return this.store.person(option)?.name ?? this.state()?.left?.[option] ?? option;
  }

  spaceName(id: string | undefined): string {
    if (!id?.startsWith(CHAMBER_PREFIX)) return this.store.spaceName(id);
    const owner = id.slice(CHAMBER_PREFIX.length);
    // The German chamber is a feminine noun.
    const chamber = this.words()?.chamber ?? '';
    return owner === this.store.state()?.you.id
      ? this.i18n.t('games.led.led.yourChamber', { chamber })
      : this.i18n.t('games.led.led.chamberOf', { chamber, name: this.store.name(owner) });
  }
}
