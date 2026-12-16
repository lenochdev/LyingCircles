/** One line for everybody who got votes, most votes first. */
export function tally(votes: Record<string, string>, name: (id: string) => string): string[] {
  const voters = new Map<string, string[]>();
  for (const [voter, choice] of Object.entries(votes)) {
    voters.set(choice, [...(voters.get(choice) ?? []), voter]);
  }
  if (voters.size === 0) return ['Niemand hat gewählt.'];
  return [...voters]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([id, by]) => `${name(id)}: ${countVotes(by.length)} (${by.map(name).join(', ')})`);
}

export function countVotes(votes: number): string {
  return votes === 1 ? '1 Stimme' : `${votes} Stimmen`;
}
