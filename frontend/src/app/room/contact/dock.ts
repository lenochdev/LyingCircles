import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { LucideChevronDown, LucideMessageCircle } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { isWide } from '../wide';

/**
 * The place for the chat, always at the bottom left of the window. On wide screens
 * it stays below the menus in the middle of the left edge, see board.ts.
 */
@Component({
  selector: 'app-dock',
  imports: [LucideChevronDown, LucideMessageCircle, TranslatePipe],
  template: `
    <section
      class="bg-panel border-line/50 fixed bottom-4 left-4 z-10 flex max-h-[max(min(34rem,100dvh-12rem),min(22rem,100dvh-2rem))] flex-col rounded-xl border shadow-2xl xl:max-h-[min(34rem,50dvh-3rem)]"
      aria-labelledby="dock-title"
      [class]="open() ? 'w-[min(18rem,100vw-2rem)]' : ''"
    >
      <h2 id="dock-title" class="shrink-0 text-lg font-semibold">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left"
          aria-controls="dock-content"
          [attr.aria-expanded]="open()"
          (click)="open.set(!open())"
        >
          <svg lucideMessageCircle size="20"></svg>
          {{ title() }}
          @if (unread() && !open()) {
            <span class="bg-lamp text-night rounded-full px-2 text-sm">{{
              'room.contact.dock.unread' | translate: { count: unread() }
            }}</span>
          }
          <!-- Lucide replaces all classes that do not come through its own input. -->
          <svg lucideChevronDown [class]="open() ? 'ml-auto' : 'ml-auto rotate-180'"></svg>
        </button>
      </h2>
      <div
        #content
        id="dock-content"
        class="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-4 *:empty:hidden"
        [hidden]="!open()"
      >
        <ng-content />
      </div>
    </section>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dock {
  readonly title = input.required<string>();
  readonly unread = input(0);

  private readonly injector = inject(Injector);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  protected readonly open = signal(isWide());

  /** Opens the chat with the cursor where you write. */
  show(): void {
    this.open.set(true);
    afterNextRender(
      () =>
        this.content()
          .nativeElement.querySelector<HTMLElement>('input:not(:disabled), textarea:not(:disabled)')
          ?.focus(),
      { injector: this.injector },
    );
  }
}
