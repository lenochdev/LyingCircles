import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { ChatDock, Contacts, GALLERY, PUBLIC, dockFor } from '../../room/contact/contacts';
import { ConversationList, Entry } from '../../room/contact/conversation-list';
import { chatKey, clockTime } from '../../room/contact/conversations';
import { Dock } from '../../room/contact/dock';
import { GalleryChat } from '../../room/contact/gallery-chat';
import { Messages } from '../../room/contact/messages';
import { PublicChat } from '../../room/contact/public-chat';
import { Led } from './led';
import { Thread } from './thread';

/** A chat of the leaders: with each other, with a player, or one they only read. */
interface Chat extends Entry {
  /** Set for the other leader. */
  partner?: string;
  /** Set for players, whom all leaders write to together. */
  player?: string;
}

/**
 * For leaders: the chats with the players, with each other and between the players.
 * Only to write: talks begin by the pictures, see seat-actions.ts.
 */
@Component({
  selector: 'app-leader-chat',
  imports: [ConversationList, Dock, GalleryChat, Messages, PublicChat, Thread, TranslatePipe],
  template: `
    <app-dock [title]="'room.contact.contactPanel.chat' | translate" [unread]="unread()">
      <app-conversation-list
        [entries]="entries()"
        [selected]="entry()?.id ?? null"
        (picked)="picked.set($event)"
      />
      @if (entry(); as entry) {
        @if (entry.id === gallery) {
          <app-gallery-chat />
        } @else if (entry.id === everybody) {
          <app-public-chat />
        } @else if (entry.player) {
          <app-thread [target]="entry.player" />
        } @else {
          <app-messages
            [conversation]="entry.id"
            [partner]="entry.name"
            [lines]="lines()"
            [readOnly]="!entry.partner"
            (sent)="contacts.send(entry.partner!, $event)"
            (read)="markRead()"
          />
        }
      } @else {
        <p class="text-pretty">{{ 'games.led.leaderChat.pick' | translate }}</p>
      }
      <p class="text-muted text-sm text-pretty">{{ note() }}</p>
    </app-dock>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaderChat implements ChatDock {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);
  protected readonly contacts = inject(Contacts);

  /** The id of the person you have selected in the circle. */
  readonly selected = input.required<string | null>();

  private readonly dock = viewChild.required(Dock);

  protected readonly gallery = GALLERY;
  protected readonly everybody = PUBLIC;

  /** The last choice, here or in the circle. */
  protected readonly picked = linkedSignal<string | null, string | null>({
    source: this.selected,
    computation: (id, previous) =>
      (id && untracked(() => this.entryOf(id))) ?? previous?.value ?? null,
  });
  protected readonly entries = computed<Chat[]>(() => {
    const you = this.store.state()?.you.id ?? '';
    const leaders = this.store
      .leaders()
      .filter(({ id }) => id !== you)
      .map(({ id, name }) => ({ id: chatKey([you, id]), partner: id, name, unread: 0 }));
    const players = this.led
      .players()
      .filter(({ id }) => id === this.picked() || this.led.messages(id).length)
      .map(({ id, name }) => ({ id, player: id, name, unread: this.led.unread(id) }));
    const chats = this.contacts.conversations().map(({ key, peers, partner, unread }) => ({
      id: key,
      partner,
      name: partner
        ? this.store.name(partner)
        : peers.map((peer) => this.store.name(peer)).join(this.i18n.t('games.led.leaderChat.and')),
      unread,
    }));
    const silent = leaders.filter(({ id }) => !chats.some((chat) => chat.id === id));
    const watched = this.store.gallery().length > 0 || this.contacts.gallery().length > 0;
    return [
      ...(watched
        ? [
            {
              id: GALLERY,
              name: this.i18n.t('room.contact.gallery.name'),
              unread: this.contacts.galleryUnread(),
            },
          ]
        : []),
      {
        id: PUBLIC,
        name: this.i18n.t('room.contact.publicChat.name'),
        unread: this.contacts.publicUnread(),
      },
      ...silent,
      ...chats.filter((chat) => chat.partner),
      ...players,
      ...chats.filter((chat) => !chat.partner),
    ];
  });
  protected readonly entry = computed(() => this.entries().find((e) => e.id === this.picked()));
  protected readonly unread = computed(() =>
    this.entries().reduce((sum, entry) => sum + entry.unread, 0),
  );
  private readonly messages = computed(
    () => this.contacts.conversations().find((chat) => chat.key === this.picked())?.messages ?? [],
  );
  protected readonly lines = computed(() => {
    const entry = this.entry();
    // If you only read along, the first person is on the left.
    const left = entry?.partner ?? this.messages().at(0)?.from;
    const lang = this.i18n.lang();
    return this.messages().map((message) => ({
      text: message.text,
      own: message.from !== left,
      caption: entry?.partner
        ? clockTime(message.at, lang)
        : `${this.store.name(message.from)}, ${clockTime(message.at, lang)}`,
    }));
  });
  protected readonly note = computed(() => {
    const comm = this.contacts.comm();
    if (this.picked() === PUBLIC || this.picked() === GALLERY) return '';
    if ((comm?.playerChat ?? 'none') === 'none') return '';
    return this.i18n.t(
      comm?.leaderSeesChat ? 'games.led.leaderChat.readAlong' : 'games.led.leaderChat.hidden',
    );
  });

  constructor() {
    dockFor(this);
  }

  /** Leaders write to every player, all of them together, and to each other. */
  reaches(person: Person): boolean {
    return this.entryOf(person.id) !== null;
  }

  open(id: string): void {
    this.picked.set(this.entryOf(id));
    this.dock().show();
  }

  /** The entry for somebody: the chat with another leader, or the thread of a player. */
  private entryOf(id: string): string | null {
    const you = this.store.state()?.you.id ?? '';
    if (id === you) return null;
    if (this.store.leaders().some((leader) => leader.id === id)) return chatKey([you, id]);
    return this.led.player(id) ? id : null;
  }

  protected markRead(): void {
    const last = this.messages().at(-1);
    if (last) this.contacts.markRead(chatKey([last.from, last.to]), last.at);
  }
}
