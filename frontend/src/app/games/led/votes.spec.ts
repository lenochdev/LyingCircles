import { Nomination, Poll } from './protocol';
import { decimal, hasOwnAnswers, isCounted, lastBallot, nextSeat } from './votes';

const nomination = (part: Partial<Nomination>): Nomination => ({
  by: 'a',
  target: 'b',
  needed: 2,
  hands: [],
  order: ['c', 'd', 'a', 'b'],
  open: true,
  votes: 0,
  ...part,
});
const poll = (part: Partial<Poll>): Poll => ({ open: false, voters: [], votes: {}, ...part });

describe('votes', () => {
  it('knows whose turn it is', () => {
    expect(nextSeat(nomination({}))).toBeUndefined();
    expect(nextSeat(nomination({ running: true }))).toBe('c');
    expect(nextSeat(nomination({ locked: 2 }))).toBe('a');
    expect(isCounted(nomination({ locked: 2 }), 'd')).toBe(true);
    expect(isCounted(nomination({ locked: 2 }), 'a')).toBe(false);
    expect(isCounted(nomination({ locked: 2 }), 'nobody')).toBe(false);
  });

  it('writes the time per seat as people do', () => {
    expect(decimal(1.5, 'de')).toBe('1,5');
    expect(decimal(2, 'en')).toBe('2.0');
  });

  it('tells answers from people', () => {
    const isPerson = (id: string) => id === 'a' || id === 'b';
    expect(hasOwnAnswers(poll({}), isPerson)).toBe(false);
    expect(hasOwnAnswers(poll({ options: ['a', 'b'] }), isPerson)).toBe(false);
    expect(hasOwnAnswers(poll({ options: ['Yes', 'No'] }), isPerson)).toBe(true);
  });

  it('skips questions and open votes when looking for the last ballot', () => {
    const ballot = poll({ voters: ['a'] });
    expect(lastBallot([ballot, poll({ text: 'A break?' }), poll({ open: true })])).toBe(ballot);
    expect(lastBallot([])).toBeUndefined();
  });
});
