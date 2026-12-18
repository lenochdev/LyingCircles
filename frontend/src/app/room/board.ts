import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../core/room-store';
import { backdropOf } from '../games/registry';
import { Backdrop } from '../home/backdrop';
import { LanguageMenu } from './language-menu';

/**
 * The layout of every game. Mark the parts that have a place of their own:
 * corner for the menus at the top right, which end with the language for everybody, edge for the rules on the right and dock for
 * the chat at the bottom left. Everything else goes above the rules. On wide screens the
 * menus stay in one row, which may reach left beyond the column over the empty top of the page.
 *
 * The circle is always in the middle of the screen, with the picture of the game behind
 * it. On wide screens only the panels scroll, and the circle keeps as far from the left
 * edge as from the column on the right. There is room for the leaders, the door of
 * rooms-menu.ts and the dock. On smaller screens the menus have a row of their own above
 * the circle and the panels come below it. --shift is for moving the circle and its
 * picture aside later.
 */
@Component({
  selector: 'app-board',
  imports: [Backdrop, LanguageMenu],
  template: `
    <main
      class="relative flex min-h-dvh flex-col gap-4 overflow-clip p-4 pb-24 xl:grid xl:h-dvh xl:grid-cols-[minmax(0,1fr)_var(--side)] xl:grid-rows-[minmax(0,1fr)] xl:pb-4 xl:[--beside:calc(var(--side)+1rem)] xl:[--side:clamp(20rem,24vw,24rem)]"
    >
      <div class="relative min-w-0 xl:col-span-full xl:row-start-1">
        <!-- Games write right on the picture, in the middle of the circle: 0.8 keeps muted text at 4.5:1. -->
        <app-backdrop place="parent" [src]="picture().src" [focus]="picture().focus" [dim]="0.8" />
        <ng-content select="app-circle" />
      </div>
      <!-- The circle spans the whole width and is positioned, so this has to be as well to lie above it and get clicks. -->
      <div
        class="flex min-h-0 flex-col gap-4 max-xl:contents xl:relative xl:col-start-2 xl:row-start-1"
      >
        <div class="flex flex-wrap justify-end gap-2 max-xl:order-first xl:flex-nowrap">
          <ng-content select="[corner]" />
          <app-language-menu />
        </div>
        <div class="flex flex-col gap-4 *:empty:hidden xl:min-h-0 xl:overflow-y-auto">
          <ng-content />
        </div>
        <ng-content select="[edge]" />
      </div>
      <ng-content select="[dock]" />
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {
  private readonly store = inject(RoomStore);

  protected readonly picture = computed(() => backdropOf(this.store.kind()));
}
