import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { chatKey, conversations, nameList } from './conversations';

/** The key of the chat of the gallery, which cannot be mistaken for that of two people. */
export const GALLERY = 'gallery';

/** How you and somebody else are about to talk alone. */
export type Relation = 'talking' | 'invited' | 'invites you' | undefined;

/** Messages and talks between two people, from your point of view. */
@Injectable()
export class Contacts {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);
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
  /** How many messages of each person you have not read yet. */
  readonly unread = computed(
    () => new Map(this.conversations().map((chat) => [chat.partner ?? chat.key, chat.unread])),
  );

  /** The person you talk to alone, or wait for in a space of your own. */
  readonly partner = computed(() => {
    const state = this.store.state();
    const talk = state?.talks?.find((t) => t.space === state.you.space);
    if (!talk?.peers.includes(this.you())) return undefined;
    return this.store.person(talk.peers.find((peer) => peer !== this.you()));
  });
  /** Who waits for your answer. */
  readonly invitations = computed(() => {
    const state = this.store.state();
    const invited = (state?.talkInvites ?? []).filter((i) => i.to === this.you());
    const ahead = (state?.talks ?? []).filter(
      (t) => t.peers.includes(this.you()) && t.space !== state?.you.space,
    );
    const ids = [
      ...invited.map((i) => i.from),
      ...ahead.map((t) => t.peers.find((peer) => peer !== this.you())),
    ];
    return ids.map((id) => this.store.person(id)).filter((person) => person !== undefined);
  });
  /** Whom you have invited. */
  readonly invited = computed(() =>
    this.store.person(this.store.state()?.talkInvites?.find((i) => i.from === this.you())?.to),
  );
  /** Everybody who is known to be in a talk right now. */
  private readonly busy = computed(() => {
    const talks = this.store.state()?.talks ?? [];
    return new Set(
      talks.flatMap((t) => t.peers.filter((id) => this.store.person(id)?.space === t.space)),
    );
  });

  conversation(id: string) {
    const key = chatKey([this.you(), id]);
    return this.conversations().find((chat) => chat.key === key);
  }

  relation(id: string): Relation {
    if (this.partner()?.id === id) return 'talking';
    if (this.invitations().some((person) => person.id === id)) return 'invites you';
    return this.invited()?.id === id ? 'invited' : undefined;
  }

  isBusy(id: string): boolean {
    return this.busy().has(id);
  }

  /** Why you cannot write to another player right now, in the language of the page. */
  chatProblem(person: Person): string | null {
    const t = (key: string, args?: Record<string, string>) => this.i18n.t(key, args);
    if (person.free) return t('room.contact.contacts.free');
    const gallery = new Set(this.store.gallery().map((p) => p.id));
    if (gallery.has(this.you()) || gallery.has(person.id)) {
      return this.store.isHost() || person.host ? null : t('room.contact.contacts.galleryHosts');
    }
    const comm = this.comm();
    const neighbors = this.store.state()?.neighbors ?? [];
    if (!comm || comm.playerChat === 'none') return t('room.contact.contacts.off');
    if (comm.playerChat === 'neighbors' && !neighbors.includes(person.id)) {
      const names = neighbors.map((id) => this.store.name(id));
      return t('room.contact.contacts.neighbors', { names: nameList(names, this.i18n.lang()) });
    }
    if (!this.allowed()?.playerChat) return t('room.contact.contacts.notNow');
    if (comm.blockChatInTalk && this.partner()) return t('room.contact.contacts.inTalk');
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

  sendToGallery(text: string): void {
    this.store.send({ type: 'sendGallery', text });
  }
}
