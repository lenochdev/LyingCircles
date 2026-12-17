import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The layout of every game. Mark the parts that have a place of their own:
 * corner for the menus at the top right, edge for the rules on the right and dock for
 * the chat at the bottom left. Everything else goes above the rules.
 *
 * On wide screens only the panels scroll. An open dock makes the circle move
 * aside, see circle.ts. On smaller ones the menus are next to the top of the circle.
 * Hosts in the lobby have so many that they need a row above it.
 */
@Component({
  selector: 'app-board',
  template: `
    <main
      class="relative flex flex-col gap-4 p-4 pb-24 max-lg:has-[app-game-picker]:pt-18 has-[[data-dock=open]]:[--dock:18.75rem] lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_clamp(20rem,24vw,24rem)] lg:grid-rows-[minmax(0,1fr)] lg:pb-4"
    >
      <div class="min-w-0">
        <ng-content select="app-circle" />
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
      <ng-content select="[dock]" />
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {}
