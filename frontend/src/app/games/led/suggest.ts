import { RoleSet } from './protocol';

/**
 * Picks random roles that match the suggested split for a number of players.
 * Roles that several people can have may come up more than once.
 */
export function suggestRoles(
  set: RoleSet,
  players: number,
  random: () => number = Math.random,
): string[] {
  const counts = set.setup?.[players];
  if (!counts) return [];
  return set.groups.flatMap((group) => {
    const pool = set.roles
      .filter((role) => role.group === group.id)
      .flatMap((role) => Array<string>(role.max ?? 1).fill(role.id));
    const picked: string[] = [];
    while (picked.length < (counts[group.id] ?? 0) && pool.length > 0) {
      picked.push(...pool.splice(Math.floor(random() * pool.length), 1));
    }
    return picked;
  });
}
