/** Mirrors the JSON types of internal/games/carriages in the Go backend. */

export type CarriageId = 'front' | 'rear';
export type Team = 'escort' | 'sparks' | 'nobody';
export type Role = 'courier' | 'igniter' | 'stowaway' | 'member';
export type Pace = 'short' | 'normal' | 'long';

export interface Card {
  team: Team;
  /** Missing if you only know the team. */
  role?: Role;
}

export interface Swap {
  round: number;
  /** Who left the front carriage, and who left the rear one. */
  front: string[];
  rear: string[];
}

export interface CarriagesState {
  pace: Pace;
  /** Missing before and after the game. */
  phase?: 'talk' | 'exchange';
  round: number;
  rounds: number;
  /** Milliseconds until the phase ends. */
  left?: number;
  hostages?: number;
  cars?: Record<string, CarriageId>;
  leaders?: Partial<Record<CarriageId, string>>;
  ready?: string[];
  swaps?: Swap[];
  card?: Card;
  /** In your own carriage. */
  votes?: Record<string, string>;
  /** What you have seen, at the end everything. */
  cards?: Record<string, Card>;
  /** Who has seen your card, and whether they know all of it. */
  shown?: Record<string, boolean>;
  /** Trades others propose to you, and whether they are about the whole card. */
  offers?: Record<string, boolean>;
  offered?: Record<string, boolean>;
  winner?: Team;
  stowaway?: boolean;
}

export type CarriagesCommand =
  | { type: 'setPace'; pace: Pace }
  | { type: 'ready'; on: boolean }
  | { type: 'vote'; target: string }
  | { type: 'show'; target: string; full: boolean }
  | { type: 'offer'; target: string; full: boolean; on: boolean }
  | { type: 'choose'; targets: string[] };
