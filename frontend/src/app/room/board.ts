import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The layout of every game. Mark the parts that have a place of their own:
 * corner for the menus at the top right, edge for the rules on the right and dock for
 * the chat at the bottom left. Everything else goes above the rules.
 *
 * On wide screens only the panels scroll. The circle leaves room on the left for the
 * door of rooms-menu.ts in the middle, and moves aside for an open dock, see
 * circle.ts. On smaller screens the menus have a row of their own above the circle.
 */
@Component({
  selector: 'app-board',
  template: `
    <main
      class="relative flex flex-col gap-4 p-4 pb-24 has-[[data-dock=open]]:[--dock:18.75rem] lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_clamp(20rem,24vw,24rem)] lg:grid-rows-[minmax(0,1fr)] lg:pb-4 lg:[--dock:3.5rem] lg:[--least:0rem]"
    >
      <div class="min-w-0">
        <ng-content select="app-circle" />
      </div>
      <div class="flex min-h-0 flex-col gap-4 max-lg:contents">
        <div class="flex flex-wrap justify-end gap-2 max-lg:order-first">
          <ng-content select="[corner]" />
        </div>
        <div class="flex flex-col gap-4 *:empty:hidden lg:min-h-0 lg:overflow-y-auto">
          <ng-content />
        </div>
        <ng-content select="[edge]" />
      </div>
      <ng-content select="[dock]" />
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {}
