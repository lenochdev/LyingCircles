import { Lang } from '../../core/i18n';
import { Chat, Pair } from '../../core/protocol';

/** A chat with what matters to you. */
export interface Conversation extends Chat {
  key: string;
  /** The other person, or undefined if you only read along. */
  partner?: string;
  unread: number;
}

/** Identifies a chat by the two people in it. */
export function chatKey(peers: Pair): string {
  return [...peers].sort().join(' ');
}

/**
 * Puts the newest conversation first. Seen has the time of the last message
 * that was on the screen. Whoever answers has read everything before.
 */
export function conversations(
  chats: Chat[],
  you: string,
  seen: ReadonlyMap<string, number>,
): Conversation[] {
  return chats
    .map((chat) => {
      const key = chatKey(chat.peers);
      const answered = chat.messages.filter((m) => m.from === you).at(-1)?.at ?? 0;
      const read = Math.max(answered, seen.get(key) ?? 0);
      return {
        ...chat,
        key,
        partner: chat.peers.includes(you) ? chat.peers.find((peer) => peer !== you) : undefined,
        unread: chat.messages.filter((m) => m.from !== you && m.at > read).length,
      };
    })
    .sort((a, b) => (b.messages.at(-1)?.at ?? 0) - (a.messages.at(-1)?.at ?? 0));
}

/** When a message was sent, e.g. "21:05", by default in the language of the page. */
export function clockTime(at: number, lang: Lang | string = document.documentElement.lang): string {
  return new Date(at).toLocaleTimeString(lang || 'en', { hour: '2-digit', minute: '2-digit' });
}

/** Names joined as the language does it, e.g. "Ada and Bela". */
export function nameList(names: readonly string[], lang: Lang): string {
  return new Intl.ListFormat(lang, { type: 'conjunction' }).format(names);
}
