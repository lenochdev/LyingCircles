import { Text } from '../../core/i18n';
import { Person } from '../../core/protocol';

/** Mirrors the JSON types of internal/games/led and internal/roleset. */

export type Side = 'good' | 'evil';
export type Phase = 'night' | 'day';

export interface RoleSet {
  id: string;
  name: Text;
  intro: Text;
  words: Words;
  rules: Rules;
  sides: Record<Side, Text>;
  groups: RoleGroup[];
  setup?: Record<string, Record<string, number>> | null;
  roles: Role[];
  author?: string;
  /** Rules of the set beyond its roles. */
  specialRules?: Text[];
  /** What changes if two particular roles are in the same game. */
  pairRules?: { roles: [string, string]; text: Text }[];
  nightSteps?: NightStep[];
}

/** Something to do at night that belongs to no role. */
export interface NightStep {
  id: string;
  name: Text;
  firstNight?: number;
  otherNights?: number;
  firstHint?: Text;
  otherHint?: Text;
  minPlayers?: number;
}

/** What things are called in the world of the set. */
export interface Words {
  hall: Text;
  rooms: Text[];
  /** A feminine noun in German. */
  chamber: Text;
  alive: Text;
  dead: Text;
  kill: Text;
  revive: Text;
  banish: Text;
  banished: Text;
}

/** The modifiers of the app, see roleset.Modifiers on the server. */
export const MODIFIERS = ['byHand', 'hideRoles', 'hideSides', 'repeatRoles'] as const;

export interface Rules {
  /** One after another with raised hands, or everybody at the same time. */
  vote: 'nominations' | 'ballot';
  /** Who is out keeps one vote. */
  ghostVote: boolean;
  /** Everybody learns the role of those who are out. */
  reveal: boolean;
  /** There are rooms for private talks during the day. */
  talks: boolean;
  /** People can join a running game, with a role that everybody knows. */
  travellers?: boolean;
  /** Hands are counted one seat after another. */
  clockwise?: boolean;
  /** Everybody notes the roles not in play: the leaders together, each player alone. */
  bluffs?: boolean;
  /** Time per seat for that, from 0.4 to 3 seconds in steps of 0.2. */
  voteSeconds?: number;
  /** The leaders may show a player their notes until the morning. */
  showNotes?: boolean;
  /** The leaders may show the role of a player to everybody. */
  showRoles?: boolean;
  /** Those who are out of the game can be nominated. */
  nominateDead?: boolean;
}

/** How votes differ from the rules for now. */
export interface VotePolicy {
  /** Only leaders see the hands and the result. */
  blind?: boolean;
  freeDeadVotes?: boolean;
  aliveCannotVote?: boolean;
  /** Replaces half of those who are alive if it is not 0. */
  minVotes?: number;
}

export interface RoleGroup {
  id: string;
  name: Text;
  /** Global roles belong to nobody, they apply to the whole game. */
  kind?: 'traveller' | 'global';
  /** Missing if the leader decides it for each person. */
  side?: Side;
  /** Where the whole group wakes up together, if it does. */
  den?: Text;
}

export interface Role {
  id: string;
  name: Text;
  group: string;
  ability: Text;
  /** The name of the Lucide icon that stands for the role, see room/icon-library.ts. */
  icon?: string;
  /** Pictures its set links for it instead, for its own side and for the other. */
  image?: string[];
  /** How many people can have the role, 1 if missing. */
  max?: number;
  firstNight?: number;
  otherNights?: number;
  hint?: Text;
  firstNightReminder?: Text;
  otherNightReminder?: Text;
  /** Markers for when the role is in the game. */
  reminders?: Text[];
  /** Markers that make sense even if nobody has the role. */
  remindersGlobal?: Text[];
  /** Modifiers the role switches on while it is in play as a global role. */
  modifiers?: Modifier[];
  /** Votes are secret while somebody alive and unimpaired has the role. */
  secretVotes?: boolean;
  /** The game masters can be nominated while the role is in the set. */
  leadersNominable?: boolean;
}

export interface Message {
  /** The id of the person who wrote it. */
  from: string;
  text: string;
  /** Empty in the lobby and after the end. */
  phase: Phase | '';
  round: number;
  /** In milliseconds since 1970. It disappears after five minutes, like every message. */
  at: number;
}

/** A reminder the leader puts on a person or on the table. */
export interface Marker {
  /** The role it belongs to, if any. */
  role?: string;
  text: string;
  /** Whether everybody sees it. */
  public?: boolean;
  /**
   * How the hand of whoever has it counts while it lies there, such as 3 or -1.
   * It is worked out when their seat is counted. Several markers multiply.
   */
  votes?: number;
}

export interface Fate {
  alive: boolean;
  /** Votes left once out of the game. */
  ghostVotes: number;
  /** Has a role that everybody knows, and is sent into exile instead of being banished. */
  traveller?: boolean;
  exiled?: boolean;
  /** Everybody sees the role. */
  revealed?: boolean;
  role?: string;
  markers?: Marker[];

  // Only leaders get what follows, and everybody gets the side in the end.
  side?: Side;
  /** What the player got when the roles were handed out. */
  given?: string;
  hideRole?: boolean;
  hideSide?: boolean;
  /** Got the role, which can happen before the start. */
  handed?: boolean;
  /** How often the player was handed a role. */
  dealt?: number;
  /** Sees the notes of the leaders until the morning. */
  seesNotes?: boolean;
  voteWeight?: number;
  /** Can always vote and never uses up a vote. */
  freeVote?: boolean;
  /** Killed in the night and not shown yet, for the leaders. */
  killed?: boolean;
  /** Uses up votes even while alive. */
  needsVoteToken?: boolean;
  messages?: Message[];
}

/** What somebody sees who is shown the notes of the leaders. */
export interface Notes {
  players: Record<string, Fate>;
  bluffs?: string[];
}

export type Player = Person & Fate;

/** Whom you can nominate: a player, or a game master with a role in the set that allows it. */
export type Nominee = Person & Pick<Fate, 'alive' | 'traveller'>;

export interface Nomination {
  /** Empty for the leaders, and so is the target. */
  by: string;
  target: string;
  exile?: boolean;
  blind?: boolean;
  needed: number;
  /**
   * What the game masters made of a nomination that could send somebody away: they
   * have yet to accept or reject it, or they did. Players do not learn it of secret
   * votes, unless it is still to come.
   */
  verdict?: 'judging' | 'accepted' | 'rejected';
  hands: string[];
  /** The seats in the order in which they are counted. */
  order?: string[];
  /** How many seats were counted already. */
  locked?: number;
  running?: boolean;
  /** Milliseconds until the next seat is counted, once the countdown is over. */
  left?: number;
  /** Milliseconds until the hands begin to count, while everybody counts down 3, 2, 1. */
  countdown?: number;
  open: boolean;
  /** The votes counted so far, and the result once the vote is closed. */
  votes: number;
  /** How far the count had come after each seat whose hand was counted, by person. */
  counts?: Record<string, number>;
  /**
   * What the open vote would come to if every hand were counted now, for those who
   * see everything: markers can still change what a hand is worth until it is counted.
   */
  expected?: number;
}

/** The finished votes of one day. */
export interface DayVotes {
  round: number;
  nominations: Nomination[];
  polls: Poll[];
}

/** A vote in which everybody names somebody at the same time. */
export interface Poll {
  open: boolean;
  /** The question, or nothing if it is about whom to banish. */
  text?: string;
  /** Ids of people or other answers. Without any, all who are alive. */
  options?: string[];
  /** Those who are out vote as well, without using up a vote. */
  allowDead?: boolean;
  voters: string[];
  /** Who votes for whom. Only your own vote until it is counted. */
  votes: Record<string, string>;
}

/**
 * What changes how a game is set up, and everybody sees which are on. With
 * byHand, game masters may change the roles dealt at random before the start,
 * deciding who gets which; without it, chance alone decides. With hideRoles and
 * hideSides, everybody gets their own role or side face down.
 */
export type Modifier = (typeof MODIFIERS)[number];

export interface LedState {
  /** Missing in the lobby and after the end. */
  phase?: Phase;
  round: number;
  rules: Rules;
  players: Record<string, Fate>;
  /** Those of today for the leaders; the others get the one going on or the last. */
  nominations: Nomination[];
  polls: Poll[];
  votesNeeded: number;
  candidate?: string;
  /** A leader has overruled the votes. */
  candidateSet?: boolean;
  /** For leaders: the role that keeps the votes secret now, see Role.secretVotes. */
  secretBy?: string;
  /** Accepted nominations came to a tie, which saves everybody. */
  tied?: boolean;
  /**
   * Leaders only: a role was changed by hand since the roles were dealt, which
   * keeps that modifier on until they are dealt again.
   */
  changedByHand?: boolean;
  /** Who was banished today, even if they stay in the game. */
  executed?: string[];
  /** Whether the game masters can be nominated, by a role in the set that allows it. */
  leadersNominable?: boolean;
  /** Leaders only: on whose behalf they may still open a nomination today. */
  nominators?: string[];
  /** The names of those who left today, by their id. */
  left?: Record<string, string>;
  /** For the leaders: the finished votes day by day. */
  history?: DayVotes[];
  /** Active roles that belong to nobody. */
  globals?: string[];
  /** What changes how the game is set up, see Modifier. Everybody sees it. */
  modifiers?: Modifier[];
  /** Roles that nobody has. Only for leaders until the end. */
  bluffs?: string[];
  /**
   * The roles the leaders pick for the next deal, before they deal them, in the lobby
   * for them and the spectators.
   */
  choice?: string[];
  votePolicy?: VotePolicy;
  talksLocked?: boolean;
  /** Known once the game is over and every role is uncovered. */
  winner?: Side;
  /** Set after the end while the leaders still uncover roles, one after another. */
  unveiling?: boolean;
  /**
   * Set in the lobby while the last game is still on view as at its end, until the
   * leaders clear it or deal again.
   */
  aftermath?: boolean;
  /** Those whose role is uncovered while unveiling. */
  unveiled?: string[];

  // What follows is about you.
  mayVote?: boolean;
  /** How often you were handed your role. The leaders can do it again before the start. */
  dealt?: number;
  /** Your own role and side, as they were given to you or as you have changed them. */
  role?: string;
  side?: Side;
  leaderNotes?: Notes;
  messages?: Message[];
  /** Who you have met in your den. */
  allies?: string[];
  visits?: Record<string, string[]>;
}

export type LedCommand =
  | { type: 'whisper'; text: string; target?: string }
  | { type: 'nominate'; target: string; by: string }
  | { type: 'cast' | 'callExile' | 'exile' | 'removeTraveller'; target: string }
  | { type: 'raiseHand'; on: boolean }
  | { type: 'setRoleset'; set: RoleSet }
  | { type: 'setRules'; rules: Rules }
  | { type: 'wake' | 'sleep'; group: string }
  | { type: 'deal' | 'chooseRoles'; roles: string[] }
  /** Hands the roles out before the start, or again. */
  | { type: 'handOut' }
  | { type: 'resetGame' }
  | { type: 'setModifier'; modifier: Modifier; on: boolean }
  | {
      type: 'assign';
      target: string;
      role: string;
      side?: Side;
    }
  | { type: 'setSide'; target: string; side: Side }
  | { type: 'setOwnRole'; role: string; side?: Side }
  | { type: 'setAlive' | 'setSeesNotes' | 'setRevealed'; target: string; on: boolean }
  /** Marks somebody killed in the night, which only the leaders see until they show it. */
  | { type: 'setKilled'; target: string; on: boolean }
  | { type: 'setTraveller'; target: string; on: boolean }
  | { type: 'setGhostVotes'; target: string; count: number }
  | { type: 'setVoteWeight'; target: string; weight: number }
  | ({ type: 'setPlayerVote'; target: string } & VoteRights)
  | { type: 'setVotePolicy'; votePolicy: VotePolicy }
  | { type: 'setCandidate'; target: string; clear?: boolean }
  | { type: 'judgeNomination'; on: boolean }
  | { type: 'execute'; target: string; survives?: boolean }
  | { type: 'setTalksLocked'; on: boolean }
  | { type: 'setBluffs' | 'setOwnBluffs'; roles: string[] }
  | { type: 'addGlobal' | 'removeGlobal'; role: string }
  | ({ type: 'addMarker' | 'removeMarker'; target: string } & Marker)
  | { type: 'end'; side: Side }
  /** Uncovers the role of somebody after the end, or without a target all roles. */
  | { type: 'unveil'; target?: string }
  | { type: 'nextPhase'; from: Phase }
  | { type: 'openPoll'; text?: string; options?: string[]; allowDead?: boolean }
  | { type: 'startVote' | 'pauseVote' | 'cancelVote' | 'restartVote' }
  /** With on, after a countdown, if nothing has been counted yet. */
  | { type: 'closeVote'; on?: boolean }
  /** The time per seat when hands are counted around the circle, also during a vote. */
  | { type: 'setVoteSpeed'; seconds: number }
  | { type: 'gather' };

export interface VoteRights {
  freeVote?: boolean;
  needsVoteToken?: boolean;
}

export const CHAMBER_PREFIX = 'chamber-';
export const DEN_PREFIX = 'den-';
