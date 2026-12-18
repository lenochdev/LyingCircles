import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts } from '../../room/contact/contacts';
import { Messages } from '../../room/contact/messages';
import { Led } from './led';
import { Message } from './protocol';

/** The private messages between one player and the leaders. */
@Component({
  selector: 'app-thread',
  imports: [Messages],
  template: `
    <app-messages
      [conversation]="player()"
      [partner]="partner()"
      [lines]="lines()"
      [problem]="problem()"
      (sent)="send($event)"
      (read)="led.markRead(player())"
    />
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Thread {
  private readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  /** The player to talk to; left out when a player talks to the leaders. */
  readonly target = input<string>();

  protected readonly player = computed(() => this.target() ?? this.store.state()?.you.id ?? '');
  protected readonly partner = computed(() =>
    this.target() ? this.store.name(this.target()) : this.i18n.t('games.led.thread.leaders'),
  );
  protected readonly lines = computed(() =>
    this.led.messages(this.player()).map((message) => ({
      text: message.text,
      // Leaders share one side of the thread.
      own: (message.from === this.player()) !== this.store.isLeader(),
      caption: this.caption(message),
    })),
  );
  protected readonly problem = computed(() =>
    this.store.isLeader() || this.contacts.allowed()?.leaderChat !== false
      ? null
      : this.i18n.t('games.led.thread.closed'),
  );

  protected send(text: string): void {
    this.led.send({ type: 'whisper', text, target: this.target() });
  }

  private caption(message: Message): string {
    const leader = this.store.leaders().find((l) => l.id === message.from);
    const author = this.store.leaders().length > 1 && leader ? leader.name : '';
    return [author, this.when(message)].filter(Boolean).join(', ');
  }

  private when(message: Message): string {
    switch (message.phase) {
      case 'night':
        return this.i18n.t('games.led.thread.night', { round: message.round });
      case 'day':
        return this.i18n.t('games.led.thread.day', { round: message.round });
      default:
        return '';
    }
  }
}
