/** Mirrors the JSON types of internal/table in the Go backend. */

import { Text } from './i18n';

export type Stage = 'lobby' | 'running' | 'ended';

/** A game people can pick. */
export interface Kind {
  id: string;
  /** Which view shows it, see games/registry.ts. */
  engine: string;
  name: Text;
  text: Text;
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
  /** In another room or a talk than you, even one you must not know of. */
  away?: boolean;
  /** See room/characters.ts. */
  character?: string;
  /**
   * A seat without a person, for somebody to take over: one that somebody left
   * during the game, or in games with a game master an empty seat, which can
   * have a role.
   */
  free?: boolean;
  /** Set by RoomStore: a free seat nobody has sat on. It is named by its number. */
  empty?: boolean;
  /** Watches from the gallery and sees everything. */
  spectator?: boolean;
  /** Wants to see everything. Only the hosts and the person know. */
  asking?: boolean;
  /** The place among those who ask for the word, from 1. Missing while the hand is down. */
  hand?: number;
}

export interface Space {
  id: string;
  name: Text;
  /** The space of a talk between two people, see Talk. */
  private?: boolean;
  /** Only who is sent there can go in. */
  hidden?: boolean;
}

/** Who may write to whom. */
export type ChatScope = 'none' | 'neighbors' | 'anyone';
/** Free is the time during the day in which there is no vote. */
export type CommWhen = 'never' | 'always' | 'day' | 'free';
/** Whether the other person has to agree before a talk begins. */
export type TalkMode = 'off' | 'invite' | 'direct';

/** What hosts decide about messages and talks between two people. */
export interface Comm {
  playerChat: ChatScope;
  playerChatWhen: CommWhen;
  /** Nobody writes to or from people who are in a talk. */
  blockChatInTalk: boolean;
  leaderSeesChat: boolean;
  leaderChatWhen: CommWhen;
  privateTalk: TalkMode;
  privateTalkWhen: CommWhen;
  /** Everybody sees who talks with whom, not only the leaders. */
  showTalks?: boolean;
}

export interface ChatMessage {
  from: string;
  to: string;
  text: string;
  /** In milliseconds since 1970. The server drops it after five minutes. */
  at: number;
}

/**
 * That a player wrote to somebody next to them, which everybody sees, as one sees
 * somebody whisper at a table: how long it was, never what.
 */
export interface Whisper {
  from: string;
  to: string;
  /** How many characters it had. */
  length: number;
  /** In milliseconds since 1970. The server forgets it after 15 seconds. */
  at: number;
}

export type Pair = [string, string];

export interface Chat {
  peers: Pair;
  messages: ChatMessage[];
}

/** People who talk alone, two or more. Some of them may not have come in yet. */
export interface Talk {
  space: string;
  peers: string[];
}

export interface TableState {
  you: {
    id: string;
    host: boolean;
    leads: boolean;
    space: string;
    /** Whether you watch without a seat. */
    gallery?: boolean;
    /** Whether you may know everything, as leaders and spectators do. */
    seesAll?: boolean;
    /** Whether you can hear the first space but nobody hears you. */
    listens?: boolean;
    /** The tokens you have set, as role ids by person. Nobody else sees them. */
    notes?: Record<string, string>;
    /** The reminders you have put, by person. Nobody else sees them either. */
    marks?: Record<string, { role?: string; text: string }[]>;
    /** Whether the gong has asked you back to the first space. */
    called?: boolean;
    /**
     * The space whose voice room you keep without being there: at night, the
     * first space, so that nobody there notices that you have left.
     */
    linger?: string;
    /** Whether you have seen everything during this game and must wait for the next one to sit down. */
    sawAll?: boolean;
    /** The seat you have left during this game, the only one you may take again before it is over. */
    ownSeat?: string;
    /** Whether the hosts have all been gone for a while and you may take over the room. */
    mayLead?: boolean;
    /** Whom you go along with from the gallery, wherever they go. */
    follows?: string;
  };
  stage: Stage;
  kind: string;
  comm: Comm;
  /** What of it is possible right now. */
  allowed: { playerChat: boolean; leaderChat: boolean; privateTalk: boolean; publicChat: boolean };
  /** Whether nobody may begin a private talk now, the leaders neither, as during a nomination. */
  talksHeld?: boolean;
  /** Who sits next to you. */
  neighbors?: string[];
  /** Yours, and for leaders who read along also those of others. */
  chats?: Chat[];
  /** The messages of the gallery and the leaders, for them. */
  gallery?: ChatMessage[];
  /** The messages of the players and the leaders to all of them, for everybody. */
  public?: ChatMessage[];
  /** The latest messages between neighbors, without what they said. */
  whispers?: Whisper[];
  /** The messages in the talk you are in, as far as you were there when they were written. */
  talkChat?: ChatMessage[];
  /** Invitations to a talk from you or to you, with the others already in the talk of the inviter. */
  talkInvites?: { from: string; to: string; with?: string[] }[];
  talks?: Talk[];
  people: Person[];
  /** The ids of the players in the order they sit, '' for an empty seat. */
  seats: string[];
  /** Whether the circle looks the same for everybody, instead of having the own seat at the bottom. */
  sameView?: boolean;
  /** How often the gong has called people back to the first space. */
  calls?: number;
  /** Whether people from the gallery can join the game: in the lobby, or on a new seat. */
  joinable?: boolean;
  spaces: Space[];
  /** The players the game is waiting for. */
  waiting?: string[];
  /** Only the view of the current engine knows what this is. */
  game: unknown;
}

export type ServerMessage =
  | { type: 'state'; state: TableState; kinds?: Kind[]; content?: unknown }
  | { type: 'error'; message: Text };

export type TableCommand =
  | { type: 'move'; space: string }
  | { type: 'pick'; game: string }
  | { type: 'kick' | 'promote' | 'demote' | 'skip' | 'removeSeat'; target: string }
  | { type: 'swapSeats'; target: string; other: string }
  | { type: 'sit'; target?: string; seat: number }
  | { type: 'stand'; target?: string }
  | { type: 'takeOver'; target: string }
  | { type: 'claimHost' | 'leaveLead' }
  | { type: 'askToSee' | 'hand'; on: boolean }
  | { type: 'note'; target: string; role: string }
  | { type: 'mark'; target: string; role?: string; text: string; on: boolean }
  | { type: 'letSee'; target: string; on: boolean }
  | { type: 'sendGallery' | 'sendPublic' | 'sendTalk'; text: string }
  | { type: 'setSeats'; count: number }
  | { type: 'setSameView'; on: boolean }
  | { type: 'setComm'; comm: Comm }
  | { type: 'sendChat'; target: string; text: string }
  | { type: 'inviteTalk' | 'acceptTalk' | 'declineTalk'; target: string }
  | { type: 'leaveTalk' }
  | { type: 'setCharacter'; character: string }
  | { type: 'rename'; name: string }
  | { type: 'follow'; target: string }
  | { type: 'start' | 'reset' };

export const MAX_HOSTS = 2;
export const MAX_PEOPLE = 22;
