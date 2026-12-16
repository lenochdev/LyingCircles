import { Type } from '@angular/core';

/** The view of every engine, loaded when somebody plays it. */
export const ENGINES: Record<string, () => Promise<Type<unknown>>> = {
  carriages: () => import('./carriages/carriages-game').then((m) => m.CarriagesGame),
  council: () => import('./council/council-game').then((m) => m.CouncilGame),
  led: () => import('./led/led-game').then((m) => m.LedGame),
  wordspy: () => import('./wordspy/wordspy-game').then((m) => m.WordspyGame),
};
