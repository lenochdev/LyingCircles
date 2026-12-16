import { Nomination, Poll } from './protocol';

/** What the raised hands are worth. Everybody counts once in a vote about an exile. */
export function handVotes(
  { hands, exile }: Pick<Nomination, 'hands' | 'exile'>,
  weight: (id: string) => number,
): number {
  const sum = hands.reduce((votes, id) => votes + (exile ? 1 : weight(id)), 0);
  return Math.max(0, sum);
}

/** Who is counted next, once the count has begun. */
export function nextSeat({ order = [], locked = 0, running }: Nomination): string | undefined {
  return running || locked > 0 ? order[locked] : undefined;
}

export function isCounted({ order = [], locked = 0 }: Nomination, id: string): boolean {
  const seat = order.indexOf(id);
  return seat >= 0 && seat < locked;
}

/** Whether the answers are something else than people, so that nobody finds them in the circle. */
export function hasOwnAnswers(poll: Poll | undefined, isPerson: (id: string) => boolean): boolean {
  return poll?.options?.some((option) => !isPerson(option)) ?? false;
}

/** The last vote about whom to banish. Other questions do not count. */
export function lastBallot(polls: Poll[]): Poll | undefined {
  return polls.filter((poll) => !poll.open && !poll.text).at(-1);
}
