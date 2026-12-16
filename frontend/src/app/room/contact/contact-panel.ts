import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';
import { ConversationList } from './conversation-list';
import { clockTime } from './conversations';
import { Messages } from './messages';
import { TalkButton } from './talk-button';

/** How to reach the person you have selected in the circle. */
@Component({
  selector: 'app-contact-panel',
  imports: [ConversationList, Messages, TalkButton],
  template: `
    @if (title(); as title) {
      <section class="panel space-y-3" aria-labelledby="contact-title">
        <h2 id="contact-title" class="text-lg font-semibold">{{ title }}</h2>
        <app-conversation-list
          [entries]="entries()"
          [selected]="person()?.id ?? null"
          (picked)="selected.set($event)"
        />
        @if (person(); as person) {
          <h3 class="font-medium">{{ person.name }}</h3>
          <app-talk-button [person]="person" />
          @if (chats()) {
            <app-messages
              [conversation]="person.id"
              [partner]="person.name"
              [lines]="lines()"
              [problem]="contacts.chatProblem(person)"
              (sent)="contacts.send(person.id, $event)"
              (read)="markRead()"
            />
          }
        } @else {
          <p class="text-muted text-sm text-pretty">{{ hint() }}</p>
        }
        <p class="text-muted text-sm text-pretty empty:hidden">{{ note() }}</p>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactPanel {
  private readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);

  /** The id of the person you have selected in the circle. */
  readonly selected = model.required<string | null>();

  protected readonly person = computed(() => {
    const id = this.selected();
    return id === this.store.state()?.you.id ? undefined : this.store.person(id ?? undefined);
  });
  private readonly conversation = computed(() => {
    const person = this.person();
    return person && this.contacts.conversation(person.id);
  });
  protected readonly entries = computed(() =>
    this.contacts.conversations().flatMap(({ partner, unread }) => {
      const person = this.store.person(partner);
      return person ? [{ id: person.id, name: person.name, unread }] : [];
    }),
  );
  protected readonly lines = computed(() =>
    (this.conversation()?.messages ?? []).map((message) => ({
      text: message.text,
      own: message.from !== this.person()?.id,
      caption: clockTime(message.at),
    })),
  );

  private readonly talks = computed(() => (this.contacts.comm()?.privateTalk ?? 'off') !== 'off');
  /** Old messages can still be read when the chat has been turned off. */
  protected readonly chats = computed(
    () => (this.contacts.comm()?.playerChat ?? 'none') !== 'none' || this.entries().length > 0,
  );
  protected readonly title = computed(() => {
    if (this.chats()) return this.talks() ? 'Chat und Gespräche' : 'Chat';
    return this.talks() ? 'Einzelgespräche' : '';
  });

  protected readonly hint = computed(() => {
    const both = this.talks() && this.chats();
    const what = both
      ? 'zu schreiben oder allein zu sprechen'
      : this.talks()
        ? 'allein zu sprechen'
        : 'zu schreiben';
    return `Wähle im Kreis jemanden, um ${what}.`;
  });
  protected readonly note = computed(() => {
    const comm = this.contacts.comm();
    const reads = comm?.leaderSeesChat ? 'liest den Chat mit' : 'kann den Chat nicht lesen';
    return [
      this.chats() && this.store.kind()?.led ? `Die Spielleitung ${reads}.` : '',
      this.talks() && !this.contacts.allowed()?.privateTalk
        ? 'Einzelgespräche sind gerade nicht möglich.'
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  });

  protected markRead(): void {
    const conversation = this.conversation();
    const last = conversation?.messages.at(-1);
    if (conversation && last) this.contacts.markRead(conversation.key, last.at);
  }
}
