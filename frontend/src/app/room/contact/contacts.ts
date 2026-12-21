import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { chatKey, conversations, nameList } from './conversations';

/** The key of the chat of the gallery, which cannot be mistaken for that of two people. */
export const GALLERY = 'gallery';
/** The key of the chat of everybody at the table, like GALLERY. */
export const PUBLIC = 'public';

/** How you and somebody else are about to talk alone. */
export type Relation = 'talking' | 'invited' | 'invites you' | undefined;

/** The chat at the bottom left, as far as you start a conversation from the circle. */
export interface ChatDock {
  /** Whether you can write to somebody there. */
  reaches(person: Person): boolean;
  /** Opens the conversation with somebody, ready to write. */
  open(id: string): void;
}

/** Makes a chat the one that the circle opens, as long as it is on the screen. */
export function dockFor(dock: ChatDock): void {
  const contacts = inject(Contacts);
  contacts.dock.set(dock);
  inject(DestroyRef).onDestroy(() => {
    if (contacts.dock() === dock) contacts.dock.set(null);
  });
}

/** Messages between two people and talks alone, from your point of view. */
@Injectable()
export class Contacts {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);
  /** The chat that is on the screen, if any. */
  readonly dock = signal<ChatDock | null>(null);
  /**
   * What you began to write and have not sent, by conversation, see Messages. Kept here,
   * so that it stays when another chat takes the place of that one.
   */
  readonly drafts = new Map<string, string>();
  /** When the newest message on the screen was sent, by the key of the chat. */
  private readonly seen = signal<ReadonlyMap<string, number>>(new Map());

  private readonly you = computed(() => this.store.state()?.you.id ?? '');
  readonly comm = computed(() => this.store.state()?.comm);
  readonly allowed = computed(() => this.store.state()?.allowed);

  readonly conversations = computed(() =>
    conversations(this.store.state()?.chats ?? [], this.you(), this.seen()),
  );
  /** The messages of the gallery and the leaders, if you may read them. */
  readonly gallery = computed(() => this.store.state()?.gallery ?? []);
  /** Whether you can write in the gallery chat, as those in it and the leaders can. */
  readonly inGalleryChat = computed(() => this.store.inGallery() || this.store.isLeader());
  readonly galleryUnread = computed(() => {
    const messages = this.gallery();
    const answered = messages.filter((m) => m.from === this.you()).at(-1)?.at ?? 0;
    const read = Math.max(answered, this.seen().get(GALLERY) ?? 0);
    return messages.filter((m) => m.from !== this.you() && m.at > read).length;
  });
  /** The messages of the players and the leaders to all of them, which the gallery reads too. */
  readonly public = computed(() => this.store.state()?.public ?? []);
  readonly publicUnread = computed(() => {
    const messages = this.public();
    const answered = messages.filter((m) => m.from === this.you()).at(-1)?.at ?? 0;
    const read = Math.max(answered, this.seen().get(PUBLIC) ?? 0);
    return messages.filter((m) => m.from !== this.you() && m.at > read).length;
  });
  /** How many messages of each person you have not read yet. */
  readonly unread = computed(
    () => new Map(this.conversations().map((chat) => [chat.partner ?? chat.key, chat.unread])),
  );

  /** The talk you are in, also while you wait in it for the others. */
  readonly talk = computed(() => {
    const state = this.store.state();
    const talk = state?.talks?.find((t) => t.space === state.you.space);
    return talk?.peers.includes(this.you()) ? talk : undefined;
  });
  /** The talk you are in the room of, also as a game master who has come along. */
  readonly room = computed(() => {
    const state = this.store.state();
    return state?.talks?.find((t) => t.space === state.you.space);
  });
  /** Who else belongs to your talk, whether they have come yet or not. */
  readonly company = computed(() =>
    (this.talk()?.peers ?? [])
      .filter((id) => id !== this.you())
      .flatMap((id) => this.store.person(id) ?? []),
  );
  /** Who wants you in a talk, and who else is in it. */
  readonly invitations = computed(() => {
    const state = this.store.state();
    const invited = (state?.talkInvites ?? [])
      .filter((i) => i.to === this.you())
      .map((i) => ({ from: i.from, with: i.with ?? [] }));
    // A talk that waits for you, because the room lets people go ahead.
    const ahead = (state?.talks ?? [])
      .filter((t) => t.peers.includes(this.you()) && t.space !== state?.you.space)
      .map((t) => {
        const inside = t.peers.filter((id) => this.store.person(id)?.space === t.space);
        const from = inside.at(0) ?? '';
        return { from, with: t.peers.filter((id) => id !== from && id !== this.you()) };
      });
    const seen = new Set<string>();
    return [...invited, ...ahead].flatMap(({ from, with: others }) => {
      if (seen.has(from)) return [];
      const person = this.store.person(from);
      if (!person) return [];
      seen.add(from);
      return [{ person, others: others.map((id) => this.store.name(id)) }];
    });
  });
  /** Whom you have asked into a talk and who has not come yet. */
  readonly invited = computed(() => {
    const state = this.store.state();
    const asked = (state?.talkInvites ?? []).filter((i) => i.from === this.you()).map((i) => i.to);
    const awaited = this.company()
      .filter((person) => person.space !== state?.you.space)
      .map((person) => person.id);
    return [...new Set([...asked, ...awaited])].flatMap((id) => this.store.person(id) ?? []);
  });
  /** Everybody who is known to be in a talk right now. */
  private readonly busy = computed(() => {
    const talks = this.store.state()?.talks ?? [];
    return new Set(
      talks.flatMap((t) => t.peers.filter((id) => this.store.person(id)?.space === t.space)),
    );
  });
  /**
   * Whether you can talk alone with anybody now: outside a game everybody at the
   * table, leaders always, and in a game as the room says. While talks are held,
   * as during a nomination, nobody.
   */
  readonly canTalk = computed(() => {
    const state = this.store.state();
    if (!state || this.store.inGallery() || state.talksHeld) return false;
    return state.stage !== 'running' || state.allowed.privateTalk || this.store.isLeader();
  });

  conversation(id: string) {
    const key = chatKey([this.you(), id]);
    return this.conversations().find((chat) => chat.key === key);
  }

  relation(id: string): Relation {
    if (this.company().some((person) => person.id === id && person.space === this.talk()?.space)) {
      return 'talking';
    }
    if (this.invitations().some(({ person }) => person.id === id)) return 'invites you';
    return this.invited().some((person) => person.id === id) ? 'invited' : undefined;
  }

  isBusy(id: string): boolean {
    return this.busy().has(id);
  }

  /**
   * Leaves the talk you are in. Game masters who have come along go back to
   * the first room.
   */
  leaveRoom(): void {
    const first = this.store.state()?.spaces[0]?.id;
    if (this.talk()) {
      this.store.send({ type: 'leaveTalk' });
    } else if (this.room() && first) {
      this.store.send({ type: 'move', space: first });
    }
  }

  /** Whether you may ask somebody to talk alone, or into the talk you are in. */
  mayTalkWith(person: Person): boolean {
    const state = this.store.state();
    if (!state || this.store.inGallery() || person.id === state.you.id || person.free) {
      return false;
    }
    if (this.store.gallery().some((p) => p.id === person.id) || state.talksHeld) return false;
    // Otherwise players can still ask a leader, also at night.
    return this.canTalk() || this.store.leaders().some((p) => p.id === person.id);
  }

  /** Why you cannot write to another player right now, in the language of the page. */
  chatProblem(person: Person): string | null {
    const t = (key: string, args?: Record<string, string>) => this.i18n.t(key, args);
    if (person.id === this.you()) return t('room.contact.contacts.off');
    if (person.free) return t('room.contact.contacts.free');
    const gallery = new Set(this.store.gallery().map((p) => p.id));
    if (gallery.has(this.you()) || gallery.has(person.id)) {
      return this.store.isHost() || person.host ? null : t('room.contact.contacts.galleryHosts');
    }
    const comm = this.comm();
    const neighbors = this.store.state()?.neighbors ?? [];
    if (!comm || comm.playerChat === 'none') return t('room.contact.contacts.off');
    if (comm.playerChat === 'neighbors' && !neighbors.includes(person.id)) {
      if (!neighbors.length) return t('room.contact.contacts.noNeighbors');
      const names = neighbors.map((id) => this.store.name(id));
      return t('room.contact.contacts.neighbors', { names: nameList(names, this.i18n.lang()) });
    }
    if (!this.allowed()?.playerChat) return t('room.contact.contacts.notNow');
    if (comm.blockChatInTalk && this.talk()) return t('room.contact.contacts.inTalk');
    if (comm.blockChatInTalk && this.isBusy(person.id)) {
      return t('room.contact.contacts.busy', { name: person.name });
    }
    return null;
  }

  markRead(key: string, at: number): void {
    if ((this.seen().get(key) ?? 0) < at) this.seen.update((seen) => new Map(seen).set(key, at));
  }

  send(target: string, text: string): void {
    this.store.send({ type: 'sendChat', target, text });
  }

  sendToEverybody(text: string): void {
    this.store.send({ type: 'sendPublic', text });
  }

  sendToGallery(text: string): void {
    this.store.send({ type: 'sendGallery', text });
  }
}
