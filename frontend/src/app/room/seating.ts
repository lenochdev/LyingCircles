export interface Direction {
  x: number;
  y: number;
}

/**
 * Where seats are, seen from the middle: clockwise, with your own seat at the
 * bottom, or without one with the first seat at the top, at twelve o'clock.
 */
export function seatDirections(count: number, bottom: number): Direction[] {
  const start = bottom < 0 ? -Math.PI / 2 : Math.PI / 2;
  const first = Math.max(0, bottom);
  return Array.from({ length: count }, (_, i) => {
    const angle = start + (2 * Math.PI * (i - first)) / count;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

/** Seat width in percent of the circle, so that neighbours never overlap. */
export function seatSize(count: number): number {
  return Math.min(26, 76 * Math.sin(Math.PI / Math.max(count, 2)));
}
