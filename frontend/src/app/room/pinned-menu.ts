import { Injectable, computed, signal } from '@angular/core';

const KEY = 'lying-circles:pinned';

/**
 * The menu that stays open at the right edge of wide screens, beside the panels, if
 * any: the board moves the circle aside for it, see board.ts. Only one at a time,
 * and the choice is remembered for the next visit.
 */
@Injectable({ providedIn: 'root' })
export class PinnedMenu {
  /** The name of the menu chosen to stay open, even while it is not there. */
  readonly name = signal<string | undefined>(read());
  /** Menus that can stay open and are there now. */
  private readonly present = signal<ReadonlySet<string>>(new Set());
  /** Whether a menu stays open now, so that there has to be room for it. */
  readonly active = computed(() => {
    const name = this.name();
    return name !== undefined && this.present().has(name);
  });

  pin(name: string | undefined): void {
    this.name.set(name);
    try {
      if (name) localStorage.setItem(KEY, name);
      else localStorage.removeItem(KEY);
    } catch {
      // Without storage it is forgotten with the page.
    }
  }

  arrive(name: string): void {
    this.present.update((names) => new Set(names).add(name));
  }

  leave(name: string): void {
    this.present.update((names) => {
      const rest = new Set(names);
      rest.delete(name);
      return rest;
    });
  }
}

function read(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}
