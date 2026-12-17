/**
 * A picture people show of themselves when their camera is off and at night. It says
 * nothing about their role. The backend has the same ids in internal/table.
 */
export interface Character {
  id: string;
  name: string;
}

export const CHARACTERS: readonly Character[] = [
  { id: 'analyst', name: 'Analytiker' },
  { id: 'deceiver', name: 'Blender' },
  { id: 'detective', name: 'Detektiv' },
  { id: 'infiltrator', name: 'Schatten' },
  { id: 'informant', name: 'Informantin' },
  { id: 'mastermind', name: 'Drahtzieher' },
  { id: 'protector', name: 'Beschützerin' },
  { id: 'saboteur', name: 'Saboteur' },
  { id: 'trickster', name: 'Gauner' },
  { id: 'witness', name: 'Zeugin' },
];

/** The small picture, which is enough for the circle and the menu. */
export function characterPicture(id: string): string {
  return `/characters/small/${id}.webp`;
}
