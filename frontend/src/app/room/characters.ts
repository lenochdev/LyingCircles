import { Text } from '../core/i18n';

/**
 * A picture people show of themselves when their camera is off and at night. It says
 * nothing about their role. The backend has the same ids in internal/table.
 */
export interface Character {
  id: string;
  name: Text;
}

export const CHARACTERS: readonly Character[] = [
  { id: 'analyst', name: { key: 'room.characters.analyst' } },
  { id: 'deceiver', name: { key: 'room.characters.deceiver' } },
  { id: 'detective', name: { key: 'room.characters.detective' } },
  { id: 'infiltrator', name: { key: 'room.characters.infiltrator' } },
  { id: 'informant', name: { key: 'room.characters.informant' } },
  { id: 'mastermind', name: { key: 'room.characters.mastermind' } },
  { id: 'protector', name: { key: 'room.characters.protector' } },
  { id: 'saboteur', name: { key: 'room.characters.saboteur' } },
  { id: 'trickster', name: { key: 'room.characters.trickster' } },
  { id: 'witness', name: { key: 'room.characters.witness' } },
];

/** The small picture, which is enough for the circle and the menu. */
export function characterPicture(id: string): string {
  return `/characters/small/${id}.webp`;
}
