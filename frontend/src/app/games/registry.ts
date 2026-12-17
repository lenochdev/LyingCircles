import { Type } from '@angular/core';
import { Kind } from '../core/protocol';
import { Picture } from '../home/backdrop';

/** The view of every engine, loaded when somebody plays it. */
export const ENGINES: Record<string, () => Promise<Type<unknown>>> = {
  carriages: () => import('./carriages/carriages-game').then((m) => m.CarriagesGame),
  council: () => import('./council/council-game').then((m) => m.CouncilGame),
  led: () => import('./led/led-game').then((m) => m.LedGame),
  wordspy: () => import('./wordspy/wordspy-game').then((m) => m.WordspyGame),
};

const DEFAULT_BACKDROP: Picture = {
  src: '/backgrounds/lying_circles_min.webp',
  focus: [0.5, 0.518],
};

/**
 * Pictures behind the circle, by kind id for one game or by engine for all games of a
 * view. Their focus goes in the middle of the circle. Text lies right on them, so they get
 * dark enough for it, see board.ts.
 */
const BACKDROPS: Partial<Record<string, Picture>> = {};

/** The picture behind the table while this game is picked or played. */
export function backdropOf(kind: Kind | undefined): Picture {
  return (kind && (BACKDROPS[kind.id] ?? BACKDROPS[kind.engine])) ?? DEFAULT_BACKDROP;
}
