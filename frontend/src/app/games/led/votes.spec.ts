import { Nomination, Poll } from './protocol';
import { handVotes, hasOwnAnswers, isCounted, lastBallot, nextSeat } from './votes';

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
  it('weighs hands, but not for an exile', () => {
    const weight = (id: string) => ({ a: 3, b: -1 })[id] ?? 1;
    expect(handVotes({ hands: ['a', 'b', 'c'] }, weight)).toBe(3);
    expect(handVotes({ hands: ['a', 'b', 'c'], exile: true }, weight)).toBe(3);
    expect(handVotes({ hands: ['a', 'c'], exile: true }, weight)).toBe(2);
    expect(handVotes({ hands: ['b'] }, weight)).toBe(0);
  });

  it('knows whose turn it is', () => {
    expect(nextSeat(nomination({}))).toBeUndefined();
    expect(nextSeat(nomination({ running: true }))).toBe('c');
    expect(nextSeat(nomination({ locked: 2 }))).toBe('a');
    expect(isCounted(nomination({ locked: 2 }), 'd')).toBe(true);
    expect(isCounted(nomination({ locked: 2 }), 'a')).toBe(false);
    expect(isCounted(nomination({ locked: 2 }), 'nobody')).toBe(false);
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
