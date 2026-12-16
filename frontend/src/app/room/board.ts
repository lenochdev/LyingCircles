import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The layout of every game: the circle stays in view, the panels scroll. */
@Component({
  selector: 'app-board',
  template: `
    <main class="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div class="lg:sticky lg:top-4 lg:self-start">
        <ng-content select="app-circle" />
      </div>
      <div class="flex flex-col gap-4 *:empty:hidden">
        <ng-content />
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {}
