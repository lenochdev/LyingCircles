import { Person } from '../../core/protocol';

/** Mirrors the JSON types of internal/games/led and internal/roleset. */

export type Side = 'good' | 'evil';
export type Phase = 'night' | 'day';

export interface RoleSet {
  id: string;
  name: string;
  intro: string;
  words: Words;
  rules: Rules;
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

export interface Rules {
  /** One after another with raised hands, or everybody at the same time. */
  vote: 'nominations' | 'ballot';
  /** Who is out keeps one vote. */
  ghostVote: boolean;
  /** Everybody learns the role of those who are out. */
  reveal: boolean;
  /** There are rooms for private talks during the day. */
  talks: boolean;
}

export interface RoleGroup {
  id: string;
  name: string;
  /** Fabled roles belong to nobody, they apply to the whole game. */
  kind?: 'traveller' | 'fabled';
  side: Side;
  /** Where the whole group wakes up together, if it does. */
  den?: string;
}

export interface Role {
  id: string;
  name: string;
  group: string;
  ability: string;
  /** How many people can have the role, 1 if missing. */
  max?: number;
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

/** A reminder the leader puts on a person. */
export interface Marker {
  /** The role it belongs to, if any. */
  role?: string;
  text: string;
}

export interface Fate {
  alive: boolean;
  /** Votes left once out of the game. */
  ghostVotes: number;
  role?: string;
  shown?: string;
  /** What the player got when the roles were handed out. */
  given?: string;
  markers?: Marker[];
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

/** A vote in which everybody names somebody at the same time. */
export interface Poll {
  open: boolean;
  voters: string[];
  /** Who votes for whom. Only your own vote until it is counted. */
  votes: Record<string, string>;
}

export interface LedState {
  /** Missing in the lobby and after the end. */
  phase?: Phase;
  round: number;
  rules: Rules;
  players: Record<string, Fate>;
  nominationsOpen: boolean;
  nominations: Nomination[];
  polls: Poll[];
  votesNeeded: number;
  candidate?: string;
  winner?: Side;
  /** Your own role, as it was given to you or as you have changed it. */
  role?: string;
  messages?: Message[];
  /** Who you have met in your den. */
  allies?: string[];
  visits?: Record<string, string[]>;
}

export type LedCommand =
  | { type: 'whisper'; text: string; target?: string }
  | { type: 'nominate' | 'cast'; target: string }
  | { type: 'raiseHand' | 'openNominations'; on: boolean }
  | { type: 'setRoleset'; set: RoleSet }
  | { type: 'setRules'; rules: Rules }
  | { type: 'wake' | 'sleep'; group: string }
  | { type: 'deal'; roles: string[] }
  | { type: 'assign'; target: string; role: string; shown: string }
  | { type: 'setOwnRole'; role: string }
  | { type: 'setAlive'; target: string; on: boolean }
  | ({ type: 'addMarker' | 'removeMarker'; target: string } & Marker)
  | { type: 'movePlayer'; target: string; space: string }
  | { type: 'end'; side: Side }
  | { type: 'nextPhase'; from: Phase }
  | { type: 'openPoll' | 'closeVote' | 'cancelVote' | 'banish' | 'gather' };

export const CHAMBER_PREFIX = 'chamber-';
export const DEN_PREFIX = 'den-';
