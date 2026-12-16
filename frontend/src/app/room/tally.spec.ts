import { tally } from './tally';

describe('tally', () => {
  const name = (id: string) => id.toUpperCase();

  it('lists who got most votes first', () => {
    expect(tally({ a: 'b', b: 'c', c: 'b' }, name)).toEqual([
      'B: 2 Stimmen (A, C)',
      'C: 1 Stimme (B)',
    ]);
  });

  it('says so if nobody has voted', () => {
    expect(tally({}, name)).toEqual(['Niemand hat gewählt.']);
  });
});
