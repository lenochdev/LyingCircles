import { RoleSet } from './protocol';
import { suggestRoles } from './suggest';

const set: RoleSet = {
  id: 't',
  name: 'Test',
  intro: '',
  words: {
    hall: '',
    rooms: [],
    chamber: '',
    alive: '',
    dead: '',
    kill: '',
    revive: '',
    banish: '',
    banished: '',
  },
  sides: { good: 'A', evil: 'B' },
  groups: [
    { id: 'g', name: 'G', side: 'good' },
    { id: 'e', name: 'E', side: 'evil' },
  ],
  setup: { 3: { g: 2, e: 1 } },
  roles: ['g1', 'g2', 'g3', 'e1', 'e2'].map((id) => ({ id, name: id, group: id[0], ability: '-' })),
};

describe('suggestRoles', () => {
  it('matches the split without duplicates', () => {
    const roles = suggestRoles(set, 3);
    expect(new Set(roles).size).toBe(3);
    expect(roles.filter((id) => id.startsWith('e'))).toHaveLength(1);
  });

  it('suggests nothing for an unknown number of players', () => {
    expect(suggestRoles(set, 4)).toEqual([]);
  });
});
