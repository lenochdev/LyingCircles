import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { LucideMoon, LucideSun } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';
import { backdropOf } from '../games/registry';
import { Backdrop, Mood } from '../home/backdrop';
import { Contacts } from './contact/contacts';
import { TalkChat } from './contact/talk-chat';
import { LanguageMenu } from './language-menu';

/**
 * The layout of every game. Mark the parts that have a place of their own:
 * corner for the menus at the top right, which end with the language for everybody;
 * left-edge and right-edge for menus in the middle of the left and right edge, such as
 * the rooms and tools on the left and the rules on the right; and dock for the chat at
 * the bottom left. While you are in a talk, its own chat is at the bottom right. Everything else goes in the column of panels. On wide screens the
 * menus at the top stay in one row, which may reach left beyond the column over the
 * empty top of the page. On smaller screens the menus of the edges join them.
 *
 * The circle is always in the middle of the screen, with the picture of the game behind
 * it. On wide screens only the panels scroll, and the circle keeps as far from the left
 * edge as from the column on the right. There is room for the leaders, the menus on the
 * left edge, which end where a single one would be in the middle, and the dock below
 * them. On smaller screens the menus have a row of their own above the circle and the
 * panels come below it. --shift is for moving the circle and its picture aside later.
 *
 * While you talk alone with somebody, the picture turns gray and darker: the circle goes
 * on without you, and only those with you stand out, see circle.ts.
 *
 * In games with days and nights, the picture is warm by day and deep blue at night, and
 * when one begins, the board says so for a moment in the middle of the circle.
 */
@Component({
  selector: 'app-board',
  imports: [Backdrop, LanguageMenu, LucideMoon, LucideSun, TalkChat, TranslatePipe],
  template: `
    <main
      class="relative flex min-h-dvh flex-col gap-4 overflow-clip p-4 pb-24 xl:grid xl:h-dvh xl:grid-cols-[minmax(0,1fr)_var(--side)] xl:grid-rows-[minmax(0,1fr)] xl:pr-18 xl:pb-4 xl:[--beside:calc(var(--side)+1rem)] xl:[--side:clamp(20rem,24vw,24rem)]"
    >
      <div class="relative min-w-0 xl:col-span-full xl:row-start-1">
        <!-- Games write right on the picture, in the middle of the circle: 0.8 keeps muted text at 4.5:1. -->
        <app-backdrop
          place="parent"
          [src]="picture().src"
          [focus]="picture().focus"
          [dim]="dim()"
          [gray]="apart()"
          [mood]="mood()"
        />
        <ng-content select="app-circle" />
        <div
          class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          role="status"
        >
          @for (dawn of dawns(); track dawn.key) {
            <p
              class="dawn bg-night/90 flex size-64 flex-col items-center justify-center gap-3 rounded-full p-8 text-center text-2xl font-semibold text-balance shadow-lg backdrop-blur-sm sm:size-80 sm:text-3xl"
              [class.text-lamp]="dawn.mood === 'day'"
            >
              @if (dawn.mood === 'night') {
                <svg lucideMoon size="48" aria-hidden="true"></svg>
              } @else {
                <svg lucideSun size="48" aria-hidden="true"></svg>
              }
              {{ 'room.board.' + dawn.mood | translate }}
            </p>
          }
        </div>
      </div>
      <!-- The circle spans the whole width and is positioned, so this has to be as well to lie above it and get clicks. -->
      <div
        class="flex min-h-0 flex-col gap-4 max-xl:contents xl:relative xl:col-start-2 xl:row-start-1"
      >
        <!-- Up to the corner of the window, past the menus of the right edge. -->
        <div class="flex flex-wrap justify-end gap-2 max-xl:order-first xl:-mr-14 xl:flex-nowrap">
          <ng-content select="[corner]" />
          <div
            class="contents xl:fixed xl:bottom-[calc(50%-1.25rem)] xl:left-4 xl:z-10 xl:flex xl:flex-col xl:gap-2"
          >
            <ng-content select="[left-edge]" />
          </div>
          <div
            class="contents xl:fixed xl:top-1/2 xl:right-4 xl:z-10 xl:flex xl:-translate-y-1/2 xl:flex-col xl:gap-2"
          >
            <ng-content select="[right-edge]" />
          </div>
          <app-language-menu />
        </div>
        <div class="flex flex-col gap-4 *:empty:hidden xl:min-h-0 xl:overflow-y-auto">
          <ng-content />
        </div>
      </div>
      <ng-content select="[dock]" />
      <app-talk-chat />
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {
  private readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);

  protected readonly picture = computed(() => backdropOf(this.store.kind()));
  /** Whether you are in a talk alone with somebody, or have come along to one. */
  protected readonly apart = computed(() => !!this.contacts.room());
  protected readonly mood = computed<Mood | undefined>(() => this.store.timeOfDay());
  protected readonly dim = computed(() => {
    if (this.apart()) return 0.9;
    return this.mood() === 'night' ? 0.86 : 0.8;
  });
  /** The time of day that has just begun, while the board says so. */
  protected readonly dawns = signal<{ mood: Mood; key: number }[]>([]);

  constructor() {
    // Not when the page has just been loaded: only a change is news.
    let known = false;
    let before: Mood | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const mood = this.mood();
      if (!this.store.state()) return;
      const news = known && mood !== undefined && mood !== before;
      known = true;
      before = mood;
      if (!news) return;
      untracked(() => {
        this.dawns.update((shown) => [{ mood, key: (shown[0]?.key ?? 0) + 1 }]);
        clearTimeout(timer);
        timer = setTimeout(() => this.dawns.set([]), 3000);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
