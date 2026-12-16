/** Mirrors the JSON types of internal/table in the Go backend. */

export type Stage = 'lobby' | 'running' | 'ended';

/** A game people can pick. */
export interface Kind {
  id: string;
  /** Which view shows it, see games/registry.ts. */
  engine: string;
  name: string;
  text: string;
  min: number;
  max: number;
  /** Led games have a human leader, who does not play. */
  led: boolean;
}

export interface Person {
  id: string;
  name: string;
  host?: boolean;
  online: boolean;
  /** Missing if you must not know it. */
  space?: string;
}

export interface Space {
  id: string;
  name: string;
  /** Open spaces have no door to lock. */
  open?: boolean;
  locked: boolean;
}

export interface TableState {
  you: { id: string; host: boolean; leads: boolean; space: string };
  stage: Stage;
  kind: string;
  people: Person[];
  /** The ids of the players in the order they sit, '' for an empty seat. */
  seats: string[];
  /** Whether the circle looks the same for everybody, instead of having the own seat at the bottom. */
  sameView?: boolean;
  spaces: Space[];
  /** The players the game is waiting for. */
  waiting?: string[];
  /** Only the view of the current engine knows what this is. */
  game: unknown;
}

export type ServerMessage =
  | { type: 'state'; state: TableState; kinds?: Kind[]; content?: unknown }
  | { type: 'error'; message: string };

export type TableCommand =
  | { type: 'move'; space: string }
  | { type: 'lock'; space: string; on: boolean }
  | { type: 'pick'; game: string }
  | { type: 'kick' | 'promote' | 'demote' | 'skip'; target: string }
  | { type: 'swapSeats'; target: string; other: string }
  | { type: 'sit'; target: string; seat: number }
  | { type: 'setSeats'; count: number }
  | { type: 'setSameView'; on: boolean }
  | { type: 'start' | 'reset' };

export const MAX_HOSTS = 2;
export const MAX_PEOPLE = 22;
