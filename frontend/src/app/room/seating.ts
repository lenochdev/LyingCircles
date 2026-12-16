export interface Direction {
  x: number;
  y: number;
}

/** Where seats are, seen from the middle: clockwise, with one seat at the bottom. */
export function seatDirections(count: number, bottom: number): Direction[] {
  const first = Math.max(0, bottom);
  return Array.from({ length: count }, (_, i) => {
    const angle = Math.PI / 2 + (2 * Math.PI * (i - first)) / count;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

/** Seat width in percent of the circle, so that neighbours never overlap. */
export function seatSize(count: number): number {
  return Math.min(26, 76 * Math.sin(Math.PI / Math.max(count, 2)));
}
