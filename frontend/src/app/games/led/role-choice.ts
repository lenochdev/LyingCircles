import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { Led } from './led';
import { Role, RoleSet } from './protocol';

/** The roles that leaders have picked for the next game, before they are dealt. */
@Injectable()
export class RoleChoice {
  private readonly led = inject(Led);

  /** How often each role is in the game. Starts empty with every other set. */
  readonly chosen = linkedSignal<RoleSet | null, ReadonlyMap<string, number>>({
    source: this.led.set,
    // The set also changes when something is added to it; drop roles no longer present.
    computation: (set, previous) => {
      if (!set || set.id !== previous?.source?.id || !previous.value.size) return new Map();
      const fabled = new Set(set.groups.filter((g) => g.kind === 'fabled').map((g) => g.id));
      const roles = new Map(set.roles.filter((r) => !fabled.has(r.group)).map((r) => [r.id, r]));
      const next = new Map<string, number>();
      for (const [id, count] of previous.value) {
        const role = roles.get(id);
        if (!role || count <= 0) continue;
        next.set(id, set.botc ? count : Math.min(count, role.max ?? 1));
      }
      return next;
    },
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
    this.chosen.update((chosen) => {
      const next = new Map(chosen);
      const count = (next.get(role.id) ?? 0) + by;
      if (count > 0) next.set(role.id, count);
      else next.delete(role.id);
      return next;
    });
  }

  deal(): void {
    this.led.send({
      type: 'deal',
      roles: [...this.chosen()].flatMap(([id, count]) => Array<string>(count).fill(id)),
    });
  }
}
