/** Mirrors the JSON types of the Go backend (internal/game, internal/roleset). */

export type Side = 'good' | 'evil';
export type Phase = 'lobby' | 'night' | 'day' | 'ended';

export interface RoleSet {
  id: string;
  name: string;
  intro: string;
  sides: Record<Side, string>;
  groups: RoleGroup[];
  setup: Record<string, Record<string, number>>;
  roles: Role[];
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
  phase: Phase;
  round: number;
}

export interface Person {
  id: string;
  name: string;
  online: boolean;
  alive: boolean;
  afterglow: number;
  space?: string;
  role?: string;
  shown?: string;
  markers?: string[];
  messages?: Message[];
}

export interface Space {
  id: string;
  name: string;
  locked: boolean;
}

export interface Nomination {
  by: string;
  target: string;
  hands: string[];
  open: boolean;
  votes: number;
}

export interface GameState {
  you: { id: string; isLeader: boolean; space: string; role?: string; messages?: Message[] };
  leaders: Person[];
  players: Person[];
  spaces: Space[];
  phase: Phase;
  round: number;
  nominationsOpen: boolean;
  nominations: Nomination[];
  votesNeeded: number;
  candidate?: string;
  winner?: Side;
  visits?: Record<string, string[]>;
}

export type ServerMessage =
  { type: 'state'; state: GameState; set?: RoleSet } | { type: 'error'; message: string };

export type Command =
  | { type: 'move'; space: string }
  | { type: 'lock'; space: string; on: boolean }
  | { type: 'whisper'; text: string; target?: string }
  | { type: 'nominate' | 'kick' | 'promote' | 'demote'; target: string }
  | { type: 'raiseHand' | 'openNominations'; on: boolean }
  | { type: 'setRoleset'; set: RoleSet }
  | { type: 'swapSeats'; target: string; other: string }
  | { type: 'deal'; roles: string[] }
  | { type: 'assign'; target: string; role: string; shown: string }
  | { type: 'setAlive'; target: string; on: boolean }
  | { type: 'addMarker'; target: string; text: string }
  | { type: 'removeMarker'; target: string; text: string }
  | { type: 'movePlayer'; target: string; space: string }
  | { type: 'end'; side: Side }
  | { type: 'nextPhase'; from: Phase }
  | { type: 'start' | 'closeVote' | 'cancelVote' | 'banish' | 'gather' | 'reset' };

export const MAX_LEADERS = 2;
export const HALL = 'hall';
export const CHAMBER_PREFIX = 'chamber-';
