import { Injectable, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { CHAMBER_PREFIX, LedCommand, LedState, Player, Role, RoleSet } from './protocol';

/** What the views of a led game share. */
@Injectable()
export class Led {
  private readonly store = inject(RoomStore);

  readonly state = computed(() => this.store.game<LedState>('led'));
  readonly set = computed(() => this.store.content() as RoleSet | null);
  readonly players = computed<Player[]>(() => {
    const fates = this.state()?.players ?? {};
    return this.store
      .players()
      .map((person) => ({ ...person, ...(fates[person.id] ?? { alive: true, ghostVotes: 0 }) }));
  });
  readonly me = computed(() => this.player(this.store.state()?.you.id));
  readonly vote = computed(() => this.state()?.nominations.find((n) => n.open));
  readonly poll = computed(() => this.state()?.polls.find((p) => p.open));
  readonly alive = computed(() =>
    this.players()
      .filter((p) => p.alive)
      .map((p) => p.id),
  );
  /** Who may still vote today. */
  readonly voters = computed(() => this.players().filter((p) => p.alive || p.ghostVotes > 0));
  readonly running = computed(() => this.state()?.phase !== undefined);

  /** The groups of the set with their roles. */
  readonly groups = computed(() =>
    (this.set()?.groups ?? []).map((group) => ({
      ...group,
      roles: this.set()?.roles.filter((role) => role.group === group.id) ?? [],
    })),
  );

  private readonly roles = computed(
    () => new Map((this.set()?.roles ?? []).map((role) => [role.id, role])),
  );

  send(command: LedCommand): void {
    this.store.play(command);
  }

  player(id: string | undefined): Player | undefined {
    return this.players().find((p) => p.id === id);
  }

  role(id: string | undefined): Role | undefined {
    return id === undefined ? undefined : this.roles().get(id);
  }

  isEvil(role: Role): boolean {
    return this.set()?.groups.find((g) => g.id === role.group)?.side === 'evil';
  }

  spaceName(id: string | undefined): string {
    if (!id?.startsWith(CHAMBER_PREFIX)) return this.store.spaceName(id);
    const owner = id.slice(CHAMBER_PREFIX.length);
    const chamber = this.set()?.words.chamber;
    return owner === this.store.state()?.you.id
      ? `Deine ${chamber}`
      : `${chamber} von ${this.store.name(owner)}`;
  }
}
