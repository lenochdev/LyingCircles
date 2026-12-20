import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Led } from './led';

/** Ends the game with the side that has won, in the start menu of the game masters. */
@Component({
  selector: 'app-end-panel',
  imports: [TranslatePipe],
  template: `
    <p class="text-muted mb-3 text-sm text-pretty">{{ 'games.led.endPanel.about' | translate }}</p>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="btn" (click)="led.send({ type: 'end', side: 'good' })">
        {{ 'games.led.controls.wins' | translate: { side: led.sideName('good') } }}
      </button>
      <button type="button" class="btn" (click)="led.send({ type: 'end', side: 'evil' })">
        {{ 'games.led.controls.wins' | translate: { side: led.sideName('evil') } }}
      </button>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EndPanel {
  protected readonly led = inject(Led);
}
