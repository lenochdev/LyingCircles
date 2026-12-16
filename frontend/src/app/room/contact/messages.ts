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

export interface Line {
  text: string;
  /** Yours are on the right. */
  own: boolean;
  caption: string;
}

/** Messages and the field to write another one. */
@Component({
  selector: 'app-messages',
  imports: [ReactiveFormsModule],
  template: `
    <div
      #log
      role="log"
      tabindex="0"
      [attr.aria-label]="'Nachrichten mit ' + partner()"
      class="max-h-60 space-y-2 overflow-y-auto"
    >
      @for (line of lines(); track $index) {
        <div class="flex flex-col" [class.items-end]="line.own">
          <p
            class="max-w-[90%] rounded-lg px-3 py-1.5 break-words whitespace-pre-wrap"
            [class]="line.own ? 'bg-raised' : 'bg-lamp text-night'"
          >
            {{ line.text }}
          </p>
          <span class="text-muted text-xs">{{ line.caption }}</span>
        </div>
      } @empty {
        @if (!problem()) {
          <p class="text-muted text-sm">Noch keine Nachrichten.</p>
        }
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
          [attr.aria-label]="'Nachricht an ' + partner()"
          [placeholder]="'An ' + partner()"
        />
        <button class="btn">Senden</button>
      </form>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Messages {
  private readonly log = viewChild.required<ElementRef<HTMLElement>>('log');
  private readonly onScreen = signal(false);
  private readonly drafts = new Map<string, string>();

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
    effect(() => {
      this.lines();
      const element = this.log().nativeElement;
      queueMicrotask(() => (element.scrollTop = element.scrollHeight));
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
    this.sent.emit(text);
    this.text.reset();
  }
}
