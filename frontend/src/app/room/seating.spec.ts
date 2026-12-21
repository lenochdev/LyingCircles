import { seatDirections, seatSize } from './seating';

describe('seating', () => {
  it('puts the given seat at the bottom', () => {
    const own = seatDirections(7, 3)[3];
    expect(own.x).toBeCloseTo(0);
    expect(own.y).toBeCloseTo(1);
  });

  it('puts the first seat at the top without an own one', () => {
    const [first, second] = seatDirections(6, -1);
    expect(first.x).toBeCloseTo(0);
    expect(first.y).toBeCloseTo(-1);
    expect(second.x).toBeGreaterThan(0); // clockwise, to the right
  });

  it('goes clockwise', () => {
    const [bottom, left, top, right] = seatDirections(4, 0);
    expect(bottom.y).toBeGreaterThan(top.y);
    expect(left.x).toBeLessThan(right.x);
  });

  it.each([2, 5, 8, 9, 10, 12, 15, 22])('keeps %i seats apart', (count) => {
    const [a, b] = seatDirections(count, 0);
    const radius = 48.5 - (0.75 * seatSize(count)) / 2; // the smallest one in circle.ts
    expect(radius * Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(seatSize(count));
  });
});
