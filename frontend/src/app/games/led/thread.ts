import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { Message } from './protocol';

/** The private messages between one player and the leaders. */
@Component({
  selector: 'app-thread',
  imports: [ReactiveFormsModule],
  template: `
    <div
      #log
      role="log"
      tabindex="0"
      [attr.aria-label]="'Nachrichten mit ' + partner()"
      class="max-h-60 space-y-2 overflow-y-auto"
    >
      @for (message of messages(); track $index) {
        <div class="flex flex-col" [class.items-end]="isOwn(message)">
          <p
            class="max-w-[90%] rounded-lg px-3 py-1.5 break-words whitespace-pre-wrap"
            [class]="isOwn(message) ? 'bg-raised' : 'bg-lamp text-night'"
          >
            {{ message.text }}
          </p>
          <span class="text-muted text-xs">{{ caption(message) }}</span>
        </div>
      } @empty {
        <p class="text-muted text-sm">Noch keine Nachrichten.</p>
      }
    </div>
    <form class="mt-3 flex gap-2" (submit)="send($event)">
      <input
        class="field"
        [formControl]="text"
        maxlength="1000"
        autocomplete="off"
        [attr.aria-label]="'Nachricht an ' + partner()"
        [placeholder]="'An ' + partner()"
      />
      <button class="btn">Senden</button>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Thread {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);
  private readonly log = viewChild.required<ElementRef<HTMLElement>>('log');

  /** The player to talk to; left out when a player talks to the leaders. */
  readonly target = input<string>();

  protected readonly text = new FormControl('', { nonNullable: true });
  protected readonly partner = computed(() =>
    this.target() ? this.store.name(this.target()) : 'die Spielleitung',
  );
  protected readonly messages = computed(() => {
    const target = this.target();
    return (target ? this.led.player(target)?.messages : this.led.state()?.messages) ?? [];
  });

  constructor() {
    effect(() => {
      this.messages();
      const element = this.log().nativeElement;
      queueMicrotask(() => (element.scrollTop = element.scrollHeight));
    });
  }

  /** Leaders share one side of the thread. */
  protected isOwn(message: Message): boolean {
    const fromPlayer = message.from === (this.target() ?? this.store.state()?.you.id);
    return fromPlayer !== this.store.isLeader();
  }

  protected caption(message: Message): string {
    const leader = this.store.leaders().find((l) => l.id === message.from);
    const author = this.store.leaders().length > 1 && leader ? leader.name : '';
    return [author, when(message)].filter(Boolean).join(', ');
  }

  protected send(event: Event): void {
    event.preventDefault();
    const text = this.text.value.trim();
    if (!text) return;
    this.led.send({ type: 'whisper', text, target: this.target() });
    this.text.reset();
  }
}

function when(message: Message): string {
  switch (message.phase) {
    case 'night':
      return `Nacht ${message.round}`;
    case 'day':
      return `Tag ${message.round}`;
    default:
      return '';
  }
}
