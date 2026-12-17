import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The layout of every game. Mark the parts that have a place of their own:
 * corner for the menus at the top right, edge for the rules on the right, side for
 * voice and rooms in the middle of the left side, and dock for the chat below them.
 * Everything else goes above the rules.
 *
 * On wide screens only the panels scroll, and the circle leaves room for the left
 * side, see circle.ts. There the leaders are above what is marked with side. On
 * smaller screens that comes below the circle, which only moves aside for an open
 * dock. The menus are then next to the top of the circle. Hosts have so many that
 * they need a row above it.
 */
@Component({
  selector: 'app-board',
  template: `
    <main
      class="relative flex flex-col gap-4 p-4 pb-24 max-lg:has-[app-settings]:pt-18 max-lg:has-[[data-dock=open]]:[--dock:18.75rem] lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_clamp(20rem,24vw,24rem)] lg:grid-rows-[minmax(0,1fr)] lg:pb-4 lg:[--dock:calc(var(--side)+1rem)] lg:[--least:0rem] lg:[--side:clamp(15rem,20vw,18rem)] lg:has-[app-leaders_li]:[--leaders:calc(min(8.5rem,14dvh)+2.5rem)]"
    >
      <div class="min-w-0">
        <ng-content select="app-circle" />
      </div>
      <div
        class="flex flex-col gap-4 lg:absolute lg:inset-y-4 lg:left-4 lg:w-(--side) lg:pt-[var(--leaders,0px)]"
      >
        <div class="flex flex-col gap-4 *:empty:hidden lg:my-auto lg:min-h-0 lg:overflow-y-auto">
          <ng-content select="[side]" />
        </div>
        <ng-content select="[dock]" />
      </div>
      <div class="flex min-h-0 flex-col gap-4">
        <div class="flex justify-end gap-2 max-lg:absolute max-lg:top-4 max-lg:right-4">
          <ng-content select="[corner]" />
        </div>
        <div class="flex flex-col gap-4 *:empty:hidden lg:min-h-0 lg:overflow-y-auto">
          <ng-content />
        </div>
        <ng-content select="[edge]" />
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {}
