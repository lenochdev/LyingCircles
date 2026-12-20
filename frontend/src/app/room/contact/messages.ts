import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { LucideSend } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../../core/room-store';
import { Contacts } from './contacts';

export interface Line {
  text: string;
  /** Yours are on the right. */
  own: boolean;
  caption: string;
}

/** Messages and the field to write another one. */
@Component({
  selector: 'app-messages',
  imports: [LucideSend, ReactiveFormsModule, TranslatePipe],
  template: `
    <div
      #log
      role="log"
      tabindex="0"
      [attr.aria-label]="'room.contact.messages.log' | translate: { partner: partner() }"
      class="h-44 min-h-16 space-y-2 overflow-y-auto"
      [hidden]="problem() && !lines().length"
    >
      @for (line of lines(); track $index) {
        <div class="flex flex-col" [class]="line.own ? 'items-end' : 'items-start'">
          <p
            class="max-w-[90%] rounded-lg px-3 py-1.5 break-words whitespace-pre-wrap"
            [class]="line.own ? 'bg-raised' : 'bg-lamp text-night'"
            [textContent]="line.text"
          ></p>
          <span class="text-muted text-xs">{{ line.caption }}</span>
        </div>
      } @empty {
        <p class="text-muted text-sm">{{ 'room.contact.messages.none' | translate }}</p>
      }
    </div>
    @if (problem(); as problem) {
      <p class="text-muted mt-2 text-sm text-pretty">{{ problem }}</p>
    } @else if (!readOnly()) {
      <form class="mt-3 flex gap-2" (submit)="submit($event)">
        <input
          class="field"
          [formControl]="text"
          maxlength="1000"
          autocomplete="off"
          [attr.aria-label]="'room.contact.messages.message' | translate: { partner: partner() }"
          [placeholder]="'room.contact.messages.to' | translate: { partner: partner() }"
        />
        <button
          class="btn btn-icon"
          [attr.aria-label]="'room.contact.messages.send' | translate"
          [title]="'room.contact.messages.send' | translate"
        >
          <svg lucideSend size="20"></svg>
        </button>
      </form>
    }
  `,
  host: {
    class: 'flex flex-col',
    '[class]': "problem() ? 'shrink-0' : 'min-h-29'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Messages {
  private readonly store = inject(RoomStore);
  private readonly log = viewChild.required<ElementRef<HTMLElement>>('log');
  private readonly onScreen = signal(false);
  private readonly drafts = inject(Contacts).drafts;

  /** Tells conversations apart, so that no draft ends up with somebody else. */
  readonly conversation = input.required<string>();
  readonly partner = input.required<string>();
  readonly lines = input.required<Line[]>();
  readonly readOnly = input(false);
  /** Why writing is not possible right now. */
  readonly problem = input<string | null>(null);
  readonly sent = output<string>();
  /** Says that the lines are on the screen, again after every new one. */
  readonly read = output<void>();

  protected readonly text = new FormControl('', { nonNullable: true });

  constructor() {
    effect((onCleanup) => {
      const id = this.conversation();
      untracked(() => this.text.setValue(this.drafts.get(id) ?? ''));
      onCleanup(() => this.drafts.set(id, this.text.value));
    });
    let lastConversation: string | undefined;
    let wasOnScreen = false;
    effect(() => {
      const id = this.conversation();
      const visible = this.onScreen();
      this.lines();
      const element = this.log().nativeElement;
      const switched = id !== lastConversation || (visible && !wasOnScreen);
      lastConversation = id;
      wasOnScreen = visible;
      if (!visible) return;
      const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
      if (switched || nearBottom) {
        queueMicrotask(() => (element.scrollTop = element.scrollHeight));
      }
    });
    effect(() => {
      if (this.lines().length && this.onScreen()) untracked(() => this.read.emit());
    });
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new IntersectionObserver(([entry]) =>
        this.onScreen.set(entry.isIntersecting),
      );
      observer.observe(this.log().nativeElement);
      destroyed.onDestroy(() => observer.disconnect());
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const text = this.text.value.trim();
    if (!text) return;
    const refused = this.store.refused();
    this.sent.emit(text);
    // What could not be sent stays, to send it again.
    if (this.store.refused() === refused) this.text.reset();
  }
}
