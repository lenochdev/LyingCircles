import { RoleSet } from './protocol';
import { suggestRoles } from './suggest';

const none = { en: '' };
const set: RoleSet = {
  id: 't',
  name: { en: 'Test' },
  intro: none,
  words: {
    hall: none,
    rooms: [],
    chamber: none,
    alive: none,
    dead: none,
    kill: none,
    revive: none,
    banish: none,
    banished: none,
  },
  rules: { vote: 'nominations', ghostVote: true, reveal: false, talks: true },
  sides: { good: { en: 'A' }, evil: { en: 'B' } },
  groups: [
    { id: 'g', name: { en: 'G' }, side: 'good' },
    { id: 'e', name: { en: 'E' }, side: 'evil' },
  ],
  setup: { 3: { g: 2, e: 1 } },
  roles: ['g1', 'g2', 'g3', 'e1', 'e2'].map((id) => ({
    id,
    name: { en: id },
    group: id[0],
    ability: { en: '-' },
  })),
};

describe('suggestRoles', () => {
  it('matches the split without duplicates', () => {
    const roles = suggestRoles(set, 3);
    expect(new Set(roles).size).toBe(3);
    expect(roles.filter((id) => id.startsWith('e'))).toHaveLength(1);
  });

  it('repeats only roles that several people can have', () => {
    const roles = set.roles.map((role) => (role.id === 'g1' ? { ...role, max: 3 } : role));
    const suggestion = suggestRoles({ ...set, roles, setup: { 7: { g: 5, e: 2 } } }, 7);
    expect(suggestion.sort()).toEqual(['e1', 'e2', 'g1', 'g1', 'g1', 'g2', 'g3']);
  });

  it('suggests nothing for an unknown number of players', () => {
    expect(suggestRoles(set, 4)).toEqual([]);
  });
});
