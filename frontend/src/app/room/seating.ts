export interface Direction {
  x: number;
  y: number;
}

/** Where seats are, seen from the middle: clockwise, with the own seat at the bottom. */
export function seatDirections(count: number, ownIndex: number): Direction[] {
  const own = Math.max(0, ownIndex);
  return Array.from({ length: count }, (_, i) => {
    const angle = Math.PI / 2 + (2 * Math.PI * (i - own)) / count;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

/** Seat width in percent of the circle, so that neighbours never overlap. */
export function seatSize(count: number): number {
  return Math.min(26, 76 * Math.sin(Math.PI / Math.max(count, 2)));
}
