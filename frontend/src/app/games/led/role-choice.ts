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
    // The set also changes when something is added to it.
    computation: (set, previous) =>
      new Map(set?.id === previous?.source?.id ? previous?.value : undefined),
  });
  readonly total = computed(() => [...this.chosen().values()].reduce((sum, n) => sum + n, 0));
  readonly canDeal = computed(
    () => this.led.players().length > 0 && this.total() === this.led.players().length,
  );
  readonly dealt = computed(
    () => this.led.players().length > 0 && this.led.players().every((p) => p.role),
  );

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
