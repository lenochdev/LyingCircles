import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { LucideChevronDown, LucideMessagesSquare } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';
import { clockTime, nameList } from './conversations';
import { Messages } from './messages';

/**
 * A window of its own for writing in the talk you are in, at the bottom right,
 * across from the chat. Only those inside read along, and only what is written
 * while they are there, see TableState.talkChat.
 */
@Component({
  selector: 'app-talk-chat',
  imports: [LucideChevronDown, LucideMessagesSquare, Messages, TranslatePipe],
  template: `
    @if (contacts.room(); as talk) {
      <section
        class="bg-panel border-lamp/60 fixed right-4 bottom-20 z-10 flex max-h-[min(26rem,100dvh-12rem)] flex-col rounded-xl border shadow-2xl max-sm:left-4 sm:bottom-4 xl:max-h-[min(26rem,50dvh-4rem)]"
        aria-labelledby="talk-chat-title"
        [class]="open() ? 'sm:w-[min(20rem,100vw-2rem)]' : ''"
      >
        <h2 id="talk-chat-title" class="shrink-0 text-lg font-semibold">
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left"
            aria-controls="talk-chat-content"
            [attr.aria-expanded]="open()"
            (click)="open.set(!open())"
          >
            <svg lucideMessagesSquare size="20"></svg>
            {{ 'room.contact.talkChat.title' | translate }}
            @if (unread() && !open()) {
              <span class="bg-lamp text-night rounded-full px-2 text-sm">{{
                'room.contact.dock.unread' | translate: { count: unread() }
              }}</span>
            }
            <svg lucideChevronDown [class]="open() ? 'ml-auto' : 'ml-auto rotate-180'"></svg>
          </button>
        </h2>
        <div
          id="talk-chat-content"
          class="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-4"
          [hidden]="!open()"
        >
          <app-messages
            [conversation]="talk.space"
            [partner]="partner()"
            [lines]="lines()"
            [readOnly]="store.inGallery()"
            (sent)="store.send({ type: 'sendTalk', text: $event })"
            (read)="markRead()"
          />
          <p class="text-muted text-sm text-pretty">
            {{
              (store.inGallery() ? 'room.contact.talkChat.listening' : 'room.contact.talkChat.note')
                | translate
            }}
          </p>
        </div>
      </section>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkChat {
  protected readonly store = inject(RoomStore);
  protected readonly contacts = inject(Contacts);
  private readonly i18n = inject(I18n);

  /** Open again in every new talk. */
  protected readonly open = linkedSignal({
    source: () => this.contacts.room()?.space,
    computation: () => true,
  });
  /** When the newest message you have seen was written. */
  private readonly seen = signal(0);

  private readonly messages = computed(() => this.store.state()?.talkChat ?? []);
  protected readonly lines = computed(() => {
    const you = this.store.state()?.you.id;
    const lang = this.i18n.lang();
    return this.messages().map((message) => ({
      text: message.text,
      own: message.from === you,
      caption:
        message.from === you
          ? clockTime(message.at, lang)
          : `${this.store.name(message.from)}, ${clockTime(message.at, lang)}`,
    }));
  });
  /** Everybody else in the talk, also leaders who have come along. */
  protected readonly partner = computed(() => {
    const state = this.store.state();
    const talk = this.contacts.room();
    const ids = new Set([
      ...(talk?.peers ?? []),
      ...(state?.people ?? []).filter((p) => p.space === talk?.space).map((p) => p.id),
    ]);
    ids.delete(state?.you.id ?? '');
    return nameList(
      [...ids].map((id) => this.store.name(id)),
      this.i18n.lang(),
    );
  });
  protected readonly unread = computed(() => {
    const you = this.store.state()?.you.id;
    return this.messages().filter((m) => m.from !== you && m.at > this.seen()).length;
  });

  protected markRead(): void {
    this.seen.set(this.messages().at(-1)?.at ?? 0);
  }
}
