import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts, GALLERY } from './contacts';
import { ConversationList, Entry } from './conversation-list';
import { clockTime } from './conversations';
import { Dock } from './dock';
import { GalleryChat } from './gallery-chat';
import { Messages } from './messages';
import { TalkButton } from './talk-button';

/** The entry for those who lead the game. It cannot be mistaken for the id of a person. */
const LEADERS = 'leaders';

/**
 * How players reach each other: those next to them, and whom they select in the
 * circle. The content is the chat with the leaders, if the game has any. From
 * the gallery, people write to each other and to the hosts.
 */
@Component({
  selector: 'app-contact-panel',
  imports: [ConversationList, Dock, GalleryChat, Messages, TalkButton],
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
        } @else if (person(); as person) {
          @if (chats() || inGallery()) {
            <app-messages
              [conversation]="person.id"
              [partner]="person.name"
              [lines]="lines()"
              [problem]="contacts.chatProblem(person)"
              (sent)="contacts.send(person.id, $event)"
              (read)="markRead()"
            />
          }
          @if (!inGallery()) {
            <app-talk-button [person]="person" />
          }
        }
        <p class="text-muted text-sm text-pretty">{{ note() }}</p>
      </app-dock>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactPanel {
  private readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** The id of the person you have selected in the circle. */
  readonly selected = input.required<string | null>();
  /** New messages from the leaders. Missing if nobody leads the game. */
  readonly fromLeaders = input<number>();

  protected readonly leaders = LEADERS;
  protected readonly gallery = GALLERY;
  protected readonly inGallery = this.store.inGallery;
  private readonly scope = computed(() => this.contacts.comm()?.playerChat ?? 'none');
  /** Whether the room has talks alone, or you can have one anyway. */
  private readonly talks = computed(
    () => (this.contacts.comm()?.privateTalk ?? 'off') !== 'off' || this.contacts.canTalk(),
  );
  /** Old messages can still be read when the chat has been turned off. */
  protected readonly chats = computed(
    () => this.scope() !== 'none' || this.contacts.conversations().length > 0,
  );

  /** The last choice, here or in the circle. There, it may be about something else. */
  protected readonly picked = linkedSignal<string | null, string | null>({
    source: this.selected,
    computation: (id, previous) =>
      id && untracked(() => this.isReachable(id)) ? id : (previous?.value ?? null),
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
    const people = [...ids].flatMap((id) => this.store.person(id) ?? []);
    const fromLeaders = this.fromLeaders();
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

  protected readonly title = computed(() => {
    if (this.chats() || this.fromLeaders() !== undefined || this.inGallery()) {
      return this.i18n.t('room.contact.contactPanel.chat');
    }
    return this.talks() ? this.i18n.t('room.contact.contactPanel.talks') : '';
  });
  protected readonly note = computed(() => {
    const t = (key: string) => this.i18n.t(key);
    const comm = this.contacts.comm();
    const canTalk = this.contacts.canTalk();
    if (this.inGallery()) return '';
    if (this.person()) {
      const reads = t(
        comm?.leaderSeesChat
          ? 'room.contact.contactPanel.reads'
          : 'room.contact.contactPanel.cannotRead',
      );
      return [
        this.chats() && this.store.kind()?.led ? reads : '',
        this.talks() && !canTalk ? t('room.contact.contactPanel.noTalks') : '',
      ]
        .filter(Boolean)
        .join(' ');
    }
    const write = this.scope() === 'anyone';
    const talk = !!(this.talks() && canTalk);
    if (!write && !talk) return '';
    return this.i18n.t('room.contact.contactPanel.pick', {
      what: write && talk ? 'both' : write ? 'write' : 'talk',
    });
  });

  protected markRead(): void {
    const conversation = this.conversation();
    const last = conversation?.messages.at(-1);
    if (conversation && last) this.contacts.markRead(conversation.key, last.at);
  }

  /** Whether there is anything to do here with somebody. */
  private isReachable(id: string): boolean {
    const state = this.store.state();
    if (!state || id === state.you.id) return false;
    if (this.inGallery()) {
      return !!this.store.person(id)?.host || this.contacts.conversation(id) !== undefined;
    }
    const person = this.store.person(id);
    return (
      (person !== undefined && this.contacts.mayTalkWith(person)) ||
      this.scope() === 'anyone' ||
      (this.scope() === 'neighbors' && (state.neighbors ?? []).includes(id)) ||
      this.contacts.relation(id) !== undefined ||
      this.contacts.conversation(id) !== undefined
    );
  }
}
