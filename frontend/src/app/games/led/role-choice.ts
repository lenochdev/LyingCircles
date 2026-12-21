import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { Role } from './protocol';

/**
 * The roles that leaders have picked for the next game, before they are dealt. The
 * server keeps them, so that the other leader and the spectators see them too.
 */
@Injectable()
export class RoleChoice {
  private readonly led = inject(Led);
  private readonly store = inject(RoomStore);

  /**
   * How often each role is in the game. Changed right away, so that the next click does
   * not undo one that is on its way, and back to the server's if it refuses one.
   */
  readonly chosen = linkedSignal<ReadonlyMap<string, number>>(() => {
    this.store.refused();
    const chosen = new Map<string, number>();
    for (const id of this.led.state()?.choice ?? []) chosen.set(id, (chosen.get(id) ?? 0) + 1);
    return chosen;
  });
  readonly total = computed(() => [...this.chosen().values()].reduce((sum, n) => sum + n, 0));
  readonly canDeal = computed(
    () => this.led.players().length > 0 && this.total() === this.led.players().length,
  );
  /** Not the roles of the last game while it is still on view. */
  readonly dealt = computed(
    () =>
      !this.led.aftermath() &&
      this.led.players().length > 0 &&
      this.led.players().every((p) => p.role),
  );
  /** Whether everybody has been handed their role, which the start needs. */
  readonly handed = computed(() => this.dealt() && this.led.players().every((p) => p.handed));

  change(role: Role, by: number): void {
    const next = new Map(this.chosen());
    const count = (next.get(role.id) ?? 0) + by;
    if (count > 0) next.set(role.id, count);
    else next.delete(role.id);
    this.set(next);
  }

  /** Picks these roles instead, for everybody who sees the choice. */
  set(chosen: ReadonlyMap<string, number>): void {
    this.chosen.set(chosen);
    this.led.send({ type: 'chooseRoles', roles: list(chosen) });
  }

  deal(): void {
    this.led.send({ type: 'deal', roles: list(this.chosen()) });
  }
}

function list(chosen: ReadonlyMap<string, number>): string[] {
  return [...chosen].flatMap(([id, count]) => Array<string>(count).fill(id));
}
