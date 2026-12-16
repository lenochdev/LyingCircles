import { Person } from '../../core/protocol';

/** Mirrors the JSON types of internal/games/led and internal/roleset. */

export type Side = 'good' | 'evil';
export type Phase = 'night' | 'day';

export interface RoleSet {
  id: string;
  name: string;
  intro: string;
  words: Words;
  sides: Record<Side, string>;
  groups: RoleGroup[];
  setup: Record<string, Record<string, number>>;
  roles: Role[];
}

/** What things are called in the world of the set. */
export interface Words {
  hall: string;
  rooms: string[];
  chamber: string;
  alive: string;
  dead: string;
  kill: string;
  revive: string;
  banish: string;
  banished: string;
}

export interface RoleGroup {
  id: string;
  name: string;
  side: Side;
}

export interface Role {
  id: string;
  name: string;
  group: string;
  ability: string;
  firstNight?: number;
  otherNights?: number;
  hint?: string;
}

export interface Message {
  /** The id of the person who wrote it. */
  from: string;
  text: string;
  /** Empty in the lobby and after the end. */
  phase: Phase | '';
  round: number;
}

export interface Fate {
  alive: boolean;
  /** Votes left once out of the game. */
  ghostVotes: number;
  role?: string;
  shown?: string;
  markers?: string[];
  messages?: Message[];
}

export type Player = Person & Fate;

export interface Nomination {
  by: string;
  target: string;
  hands: string[];
  open: boolean;
  votes: number;
}

export interface LedState {
  /** Missing in the lobby and after the end. */
  phase?: Phase;
  round: number;
  players: Record<string, Fate>;
  nominationsOpen: boolean;
  nominations: Nomination[];
  votesNeeded: number;
  candidate?: string;
  winner?: Side;
  role?: string;
  messages?: Message[];
  visits?: Record<string, string[]>;
}

export type LedCommand =
  | { type: 'whisper'; text: string; target?: string }
  | { type: 'nominate'; target: string }
  | { type: 'raiseHand' | 'openNominations'; on: boolean }
  | { type: 'setRoleset'; set: RoleSet }
  | { type: 'deal'; roles: string[] }
  | { type: 'assign'; target: string; role: string; shown: string }
  | { type: 'setAlive'; target: string; on: boolean }
  | { type: 'addMarker' | 'removeMarker'; target: string; text: string }
  | { type: 'movePlayer'; target: string; space: string }
  | { type: 'end'; side: Side }
  | { type: 'nextPhase'; from: Phase }
  | { type: 'closeVote' | 'cancelVote' | 'banish' | 'gather' };

export const CHAMBER_PREFIX = 'chamber-';
