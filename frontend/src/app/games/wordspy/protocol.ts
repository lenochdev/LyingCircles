/** Mirrors the JSON types of internal/games/wordspy in the Go backend. */

import { Text } from '../../core/i18n';

export interface WordspyResult {
  round: number;
  votes: Record<string, string>;
  /** Missing after a tie. */
  out?: string;
}

export interface WordspyTopic {
  id: string;
  name: Text;
}

export interface WordspyState {
  /** Only in the lobby. */
  topics?: WordspyTopic[];
  /** The id of the topic, empty for any. */
  topic: string;
  /** Missing before and after the game. */
  phase?: 'hints' | 'vote' | 'guess';
  round: number;
  theme?: Text;
  /** Missing for spies until the end. Everybody reads it in their own language. */
  word?: Text;
  spy: boolean;
  /** How many there were at the start. */
  spies: number;
  /** Everybody who was voted out, and whether they were a spy. */
  out: Record<string, boolean>;
  turn?: string;
  voters?: string[];
  vote?: string;
  results?: WordspyResult[];
  caught?: string;
  /** The words to choose from, if you were caught. The guess is the index of one. */
  options?: Text[];
  guess?: Text;
  winner?: 'group' | 'spies';
  allSpies?: string[];
}

export type WordspyCommand =
  | { type: 'setTopic'; topic: string }
  | { type: 'done' }
  | { type: 'cast'; target: string }
  | { type: 'guess'; index: number };
