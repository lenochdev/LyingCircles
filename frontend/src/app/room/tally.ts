import { I18n } from '../core/i18n';

/** One line for everybody who got votes, most votes first, in the language of the page. */
export function tally(
  votes: Record<string, string>,
  name: (id: string) => string,
  i18n: I18n,
): string[] {
  const voters = new Map<string, string[]>();
  for (const [voter, choice] of Object.entries(votes)) {
    voters.set(choice, [...(voters.get(choice) ?? []), voter]);
  }
  if (voters.size === 0) return [i18n.t('room.tally.nobody')];
  return [...voters]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([id, by]) => `${name(id)}: ${countVotes(by.length, i18n)} (${by.map(name).join(', ')})`);
}

export function countVotes(votes: number, i18n: I18n): string {
  return i18n.t('room.tally.votes', { votes });
}
