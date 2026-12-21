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
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { ChatDock, Contacts, GALLERY, PUBLIC, dockFor } from './contacts';
import { ConversationList, Entry } from './conversation-list';
import { clockTime } from './conversations';
import { Dock } from './dock';
import { GalleryChat } from './gallery-chat';
import { Messages } from './messages';
import { PublicChat } from './public-chat';

/** The entry for those who lead the game. It cannot be mistaken for the id of a person. */
const LEADERS = 'leaders';

/**
 * How players write to each other: to everybody at the table, to those next to them,
 * and to whom they select in the circle. The content is the chat with the leaders, if
 * the game has any. From the gallery, people write to each other and to the hosts,
 * and read what the table writes to everybody. Only to write: talks alone begin by
 * the picture in the circle, see seat-actions.ts.
 */
@Component({
  selector: 'app-contact-panel',
  imports: [ConversationList, Dock, GalleryChat, Messages, PublicChat],
  template: `
    @if (title(); as title) {
      <app-dock [title]="title" [unread]="unread()">
        <app-conversation-list
          [entries]="entries()"
          [selected]="current()"
          (picked)="picked.set($event)"
        />
        @if (current() === leaders) {
          <ng-content />
        } @else if (current() === gallery) {
          <app-gallery-chat />
        } @else if (current() === everybody) {
          <app-public-chat />
        } @else if (person(); as person) {
          <app-messages
            [conversation]="person.id"
            [partner]="person.name"
            [lines]="lines()"
            [problem]="contacts.chatProblem(person)"
            (sent)="contacts.send(person.id, $event)"
            (read)="markRead()"
          />
        }
        <p class="text-muted text-sm text-pretty">{{ note() }}</p>
      </app-dock>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactPanel implements ChatDock {
  private readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** The id of the person you have selected in the circle. */
  readonly selected = input.required<string | null>();
  /** New messages from the leaders. Missing if nobody leads the game. */
  readonly fromLeaders = input<number>();

  private readonly dock = viewChild(Dock);

  protected readonly leaders = LEADERS;
  protected readonly gallery = GALLERY;
  protected readonly everybody = PUBLIC;
  protected readonly inGallery = this.store.inGallery;
  private readonly scope = computed(() => this.contacts.comm()?.playerChat ?? 'none');
  /** Old messages can still be read when the chat has been turned off. */
  protected readonly chats = computed(
    () => this.scope() !== 'none' || this.contacts.conversations().length > 0,
  );

  /** The last choice, here or in the circle. There, it may be about something else. */
  protected readonly picked = linkedSignal<string | null, string | null>({
    source: this.selected,
    computation: (id, previous) =>
      (id && untracked(() => this.entryOf(id))) ?? previous?.value ?? null,
  });
  protected readonly entries = computed<Entry[]>(() => {
    const unread = this.contacts.unread();
    const partners = this.contacts.conversations().flatMap((chat) => chat.partner ?? []);
    const others = new Set([...partners, this.picked()]);
    const ids = new Set([
      // The circle goes clockwise, so the second one sits on your left.
      ...(this.scope() === 'none' ? [] : [...(this.store.state()?.neighbors ?? [])].reverse()),
      // In the order they sit, so that a new message does not move anything.
      ...this.store.players().flatMap(({ id }) => (others.has(id) ? id : [])),
      ...partners,
    ]);
    if (this.inGallery()) {
      // From the gallery, the hosts can always be reached.
      for (const host of this.store.hosts()) {
        if (host.id !== this.store.state()?.you.id) ids.add(host.id);
      }
    }
    // Nobody sits on an empty seat to write to, also not after somebody stood up there.
    const people = [...ids].flatMap((id) => {
      const person = this.store.person(id);
      return person && !person.free ? person : [];
    });
    const fromLeaders = this.fromLeaders();
    const everybody = {
      id: PUBLIC,
      name: this.i18n.t('room.contact.publicChat.name'),
      unread: this.contacts.publicUnread(),
    };
    return [
      ...(this.inGallery()
        ? [
            {
              id: GALLERY,
              name: this.i18n.t('room.contact.gallery.name'),
              unread: this.contacts.galleryUnread(),
            },
          ]
        : []),
      ...(fromLeaders === undefined
        ? []
        : [
            {
              id: LEADERS,
              name: this.i18n.t('room.contact.contactPanel.leaders'),
              unread: fromLeaders,
            },
          ]),
      everybody,
      ...people.map(({ id, name }) => ({ id, name, unread: unread.get(id) ?? 0 })),
    ];
  });
  protected readonly current = computed(() => {
    const entries = this.entries();
    return (entries.find((entry) => entry.id === this.picked()) ?? entries.at(0))?.id ?? null;
  });
  protected readonly unread = computed(() =>
    this.entries().reduce((sum, entry) => sum + entry.unread, 0),
  );
  protected readonly person = computed(() => this.store.person(this.current() ?? undefined));
  private readonly conversation = computed(() => {
    const person = this.person();
    return person && this.contacts.conversation(person.id);
  });
  protected readonly lines = computed(() =>
    (this.conversation()?.messages ?? []).map((message) => ({
      text: message.text,
      own: message.from !== this.person()?.id,
      caption: clockTime(message.at, this.i18n.lang()),
    })),
  );

  /** Everybody at the table has the chat of everybody. */
  protected readonly title = computed(() => this.i18n.t('room.contact.contactPanel.chat'));
  protected readonly note = computed(() => {
    const t = (key: string) => this.i18n.t(key);
    const comm = this.contacts.comm();
    if (this.inGallery() || this.current() === PUBLIC) return '';
    if (this.person()) {
      if (!this.chats() || !this.store.kind()?.led) return '';
      return t(
        comm?.leaderSeesChat
          ? 'room.contact.contactPanel.reads'
          : 'room.contact.contactPanel.cannotRead',
      );
    }
    return this.scope() === 'anyone' ? t('room.contact.contactPanel.pick') : '';
  });

  constructor() {
    dockFor(this);
  }

  reaches(person: Person): boolean {
    if (!this.title()) return false;
    if (this.leads(person.id)) return true;
    return (
      this.contacts.chatProblem(person) === null ||
      this.contacts.conversation(person.id) !== undefined
    );
  }

  open(id: string): void {
    this.picked.set(this.leads(id) ? LEADERS : id);
    this.dock()?.show();
  }

  /** Whether players write to somebody in the chat with the leaders. */
  private leads(id: string): boolean {
    return (
      this.fromLeaders() !== undefined && this.store.leaders().some((leader) => leader.id === id)
    );
  }

  /** The entry for somebody, if you can write to them here or read what you wrote. */
  private entryOf(id: string): string | null {
    if (this.leads(id)) return LEADERS;
    return this.isReachable(id) ? id : null;
  }

  protected markRead(): void {
    const conversation = this.conversation();
    const last = conversation?.messages.at(-1);
    if (conversation && last) this.contacts.markRead(conversation.key, last.at);
  }

  /** Whether you can write to somebody here, or read what you wrote. */
  private isReachable(id: string): boolean {
    const state = this.store.state();
    const person = this.store.person(id);
    if (!state || id === state.you.id || !person || person.free) return false;
    if (this.inGallery()) {
      return (
        this.store.isHost() ||
        !!this.store.person(id)?.host ||
        this.contacts.conversation(id) !== undefined
      );
    }
    return (
      this.scope() === 'anyone' ||
      (this.scope() === 'neighbors' && (state.neighbors ?? []).includes(id)) ||
      this.contacts.conversation(id) !== undefined
    );
  }
}
