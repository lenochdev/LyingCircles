import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  booleanAttribute,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { LucideDynamicIcon, LucideIcon, LucidePin, LucidePinOff, LucideX } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { PinnedMenu } from './pinned-menu';

/** Remembers the open menu when another game replaces the whole view. */
@Injectable()
export class OpenMenu {
  name?: string;

  constructor() {
    const store = inject(RoomStore);
    const stage = computed(() => store.state()?.stage);
    // Some menus are gone when a game starts. They must not open again after it.
    effect(() => {
      stage();
      this.name = undefined;
    });
  }
}

/**
 * A symbol in the corner that opens a panel below it. The content stays alive
 * while the panel is closed, unless it depends on open. What is marked with foot
 * stays in view at the bottom while the rest scrolls. A menu whose symbol is on an
 * edge of wide screens, see board.ts, opens next to it instead. One that is pinnable
 * can stay open at the right edge of wide screens, until it is closed.
 */
@Component({
  selector: 'app-menu',
  imports: [LucideDynamicIcon, LucidePin, LucidePinOff, LucideX, TranslatePipe],
  template: `
    <button
      type="button"
      class="btn btn-icon relative"
      aria-haspopup="dialog"
      [attr.popovertarget]="name()"
      [attr.aria-label]="description()"
      [title]="description()"
    >
      <svg [lucideIcon]="icon()"></svg>
      @if (badge()) {
        <span
          class="bg-lamp text-night absolute -top-1.5 -right-1.5 min-w-5 rounded-full px-1 text-xs leading-5 font-bold"
          aria-hidden="true"
          >{{ badge() }}</span
        >
      }
    </button>
    <div
      #panel
      popover
      role="dialog"
      class="bg-night text-ink border-line fixed inset-auto top-16 right-4 max-h-[max(100dvh-10rem,min(20rem,100dvh-5rem))] w-[min(24rem,100vw-2rem)] flex-col rounded-xl border shadow-2xl open:flex"
      [class]="beside()"
      [id]="name()"
      [attr.aria-labelledby]="name() + '-title'"
      (toggle)="toggled(panel.matches(':popover-open'))"
    >
      <div class="flex shrink-0 items-center justify-between gap-2 py-2 pr-3 pl-4">
        <h2 class="mr-auto text-lg font-semibold" [id]="name() + '-title'">{{ label() }}</h2>
        @if (pinnable()) {
          <button
            type="button"
            class="btn btn-icon btn-quiet max-xl:hidden"
            [attr.aria-pressed]="pinned()"
            [attr.aria-label]="(pinned() ? 'room.menu.unpin' : 'room.menu.pin') | translate"
            [title]="(pinned() ? 'room.menu.unpin' : 'room.menu.pin') | translate"
            (click)="togglePin()"
          >
            @if (pinned()) {
              <svg lucidePinOff></svg>
            } @else {
              <svg lucidePin></svg>
            }
          </button>
        }
        <button
          type="button"
          class="btn btn-icon btn-quiet"
          popovertargetaction="hide"
          [attr.aria-label]="'common.close' | translate"
          [attr.popovertarget]="name()"
        >
          <svg lucideX></svg>
        </button>
      </div>
      <div class="flex min-h-0 flex-col gap-3 overflow-y-auto px-3 pb-3 *:empty:hidden">
        <ng-content />
      </div>
      <div class="border-line/50 shrink-0 border-t p-3 empty:hidden">
        <ng-content select="[foot]" />
      </div>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Menu {
  private readonly last = inject(OpenMenu);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  /** The id of the panel. Buttons elsewhere can open it with popovertarget. */
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly icon = input.required<LucideIcon>();
  /** What the symbol says in a few letters, such as how many there are. */
  readonly badge = input<string | number>();
  /** How things are, for the button only, such as whether the microphone is on. */
  readonly status = input<string>();
  /** The edge of wide screens the symbol is on, see board.ts. */
  readonly edge = input<'left' | 'right'>();
  /** Whether it can stay open at the right edge of wide screens. */
  readonly pinnable = input(false, { transform: booleanAttribute });

  private readonly pins = inject(PinnedMenu);
  protected readonly pinned = computed(() => this.pinnable() && this.pins.name() === this.name());

  protected readonly beside = computed(() => {
    // From below the menus at the top down to the bottom, beside the panels.
    if (this.pinned())
      return 'xl:top-16 xl:bottom-4 xl:right-18 xl:h-auto xl:max-h-none xl:w-(--script)';
    switch (this.edge()) {
      // In the middle, but clear of the menus at the top.
      case 'left':
        return 'xl:top-1/2 xl:right-auto xl:left-18 xl:max-h-[calc(100dvh-9rem)] xl:-translate-y-1/2';
      case 'right':
        return 'xl:top-1/2 xl:right-18 xl:max-h-[calc(100dvh-9rem)] xl:-translate-y-1/2';
      default:
        return 'xl:max-h-[calc(100dvh-5rem)]';
    }
  });

  protected readonly description = computed(() =>
    [this.label(), this.status()].filter(Boolean).join(', '),
  );

  readonly open = signal(false);

  constructor() {
    // A pinned menu stays open: not even a click elsewhere closes it.
    afterRenderEffect(() => {
      const pinned = this.pinned();
      const panel = this.panel().nativeElement;
      if ((panel.popover === 'manual') === pinned) return;
      if (panel.matches(':popover-open')) panel.hidePopover();
      panel.popover = pinned ? 'manual' : 'auto';
      if (pinned) panel.showPopover();
    });
    effect(() => {
      if (!this.pinnable()) return;
      const name = this.name();
      untracked(() => this.pins.arrive(name));
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.pinnable()) this.pins.leave(this.name());
    });
    afterNextRender(() => {
      if (this.last.name !== this.name()) return;
      const panel = this.panel().nativeElement;
      panel.showPopover();
      // What had the focus is gone. This is the new game if somebody picked one.
      (panel.querySelector<HTMLElement>('input:checked') ?? panel.querySelector('button'))?.focus();
    });
  }

  protected toggled(open: boolean): void {
    this.open.set(open);
    // Closing it lets it go.
    if (!open && this.pinned()) this.pins.pin(undefined);
    if (open) this.last.name = this.name();
    else if (this.last.name === this.name()) this.last.name = undefined;
  }

  close(): void {
    this.panel().nativeElement.hidePopover();
  }

  protected togglePin(): void {
    this.pins.pin(this.pinned() ? undefined : this.name());
  }
}
