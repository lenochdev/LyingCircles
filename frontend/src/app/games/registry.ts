import { Type } from '@angular/core';

/** The view of every engine, loaded when somebody plays it. */
export const ENGINES: Record<string, () => Promise<Type<unknown>>> = {
  led: () => import('./led/led-game').then((m) => m.LedGame),
  wordspy: () => import('./wordspy/wordspy-game').then((m) => m.WordspyGame),
};
