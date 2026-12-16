/** Mirrors the JSON types of internal/games/council in the Go backend. */

export type Faction = 'pilots' | 'smugglers';
export type Role = 'pilot' | 'smuggler' | 'crow';
export type Decree = 'light' | 'fog';
export type Phase = 'nominate' | 'vote' | 'discard' | 'enact' | 'veto' | 'use';
export type Power = 'check' | 'peek' | 'appoint' | 'expel';

export interface Turn {
  chair: string;
  office: string;
  yes: string[];
  no: string[];
  passed: boolean;
  decree?: Decree;
  /** It came from the pile after too many failed elections. */
  forced?: boolean;
  vetoed?: boolean;
  power?: Power;
  target?: string;
}

export interface CouncilState {
  /** Missing before and after the game. */
  phase?: Phase;
  chair?: string;
  office?: string;
  light: number;
  fog: number;
  /** What each fog decree brings, '' for nothing. */
  powers?: (Power | '')[];
  failed: number;
  pile: number;
  barred?: string[];
  voters?: string[];
  vote?: boolean;
  /** Only if you choose from it. */
  hand?: Decree[];
  canVeto?: boolean;
  power?: Power;
  targets?: string[];
  /** The next decrees, only for a chair who may look at them. */
  next?: Decree[];
  out?: string[];
  role?: Role;
  known?: Record<string, Role>;
  checked?: Record<string, Faction>;
  turns?: Turn[];
  winner?: Faction;
  reason?: 'light' | 'fog' | 'crow' | 'expelled';
}

export type CouncilCommand =
  | { type: 'nominate'; target: string }
  | { type: 'vote'; on: boolean }
  | { type: 'discard' | 'enact'; index: number }
  | { type: 'veto' }
  | { type: 'answer'; on: boolean }
  | { type: 'use'; target?: string };

export const LIGHT_TO_WIN = 5;
export const MAX_FAILED = 3;
