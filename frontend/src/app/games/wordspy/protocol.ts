/** Mirrors the JSON types of internal/games/wordspy in the Go backend. */

export interface WordspyResult {
  round: number;
  votes: Record<string, string>;
  /** Missing after a tie. */
  out?: string;
}

export interface WordspyState {
  /** Only in the lobby. */
  topics?: string[];
  /** Empty for any topic. */
  topic: string;
  /** Missing before and after the game. */
  phase?: 'hints' | 'vote' | 'guess';
  round: number;
  theme?: string;
  /** Missing for spies until the end. */
  word?: string;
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
  /** The words to choose from, if you were caught. */
  options?: string[];
  guess?: string;
  winner?: 'group' | 'spies';
  allSpies?: string[];
}

export type WordspyCommand =
  | { type: 'setTopic'; topic: string }
  | { type: 'done' }
  | { type: 'cast'; target: string }
  | { type: 'guess'; index: number };
