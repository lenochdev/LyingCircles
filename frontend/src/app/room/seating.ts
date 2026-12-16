export interface Position {
  left: number;
  top: number;
}

/** Places seats clockwise on a circle (in percent), with the own seat at the bottom. */
export function seatPositions(count: number, ownIndex: number): Position[] {
  const radius = 41;
  const own = Math.max(0, ownIndex);
  return Array.from({ length: count }, (_, i) => {
    const angle = Math.PI / 2 + (2 * Math.PI * (i - own)) / count;
    return { left: 50 + radius * Math.cos(angle), top: 50 + radius * Math.sin(angle) };
  });
}

/** Seat width in percent, so that neighbours never overlap. */
export function seatSize(count: number): number {
  return Math.min(17, 210 / Math.max(count, 1));
}
