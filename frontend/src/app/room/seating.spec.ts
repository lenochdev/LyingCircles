import { seatPositions, seatSize } from './seating';

describe('seating', () => {
  it('puts the own seat at the bottom', () => {
    const own = seatPositions(7, 3)[3];
    expect(own.left).toBeCloseTo(50);
    expect(own.top).toBeCloseTo(91);
  });

  it('goes clockwise', () => {
    const [bottom, left, top, right] = seatPositions(4, 0);
    expect(bottom.top).toBeGreaterThan(top.top);
    expect(left.left).toBeLessThan(right.left);
  });

  it.each([2, 5, 12, 15, 20])('keeps %i seats apart', (count) => {
    const [a, b] = seatPositions(count, 0);
    expect(Math.hypot(a.left - b.left, a.top - b.top)).toBeGreaterThan(seatSize(count));
  });
});
