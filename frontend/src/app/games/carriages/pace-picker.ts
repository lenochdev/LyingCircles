import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Carriages } from './carriages';
import { Pace } from './protocol';

/** Lets hosts choose how long the rounds are. */
@Component({
  selector: 'app-pace-picker',
  imports: [TranslatePipe],
  template: `
    <section class="panel">
      <fieldset>
        <legend class="panel-title">{{ 'games.carriages.pacePicker.legend' | translate }}</legend>
        @for (pace of paces; track pace) {
          <label class="flex min-h-8 items-center gap-3">
            <input
              type="radio"
              name="pace"
              class="accent-lamp size-4 shrink-0"
              [value]="pace"
              [checked]="pace === game.state()?.pace"
              (change)="game.send({ type: 'setPace', pace })"
            />
            <span>{{ 'games.carriages.pacePicker.paces.' + pace | translate }}</span>
          </label>
        }
      </fieldset>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacePicker {
  protected readonly game = inject(Carriages);
  protected readonly paces: Pace[] = ['short', 'normal', 'long'];
}
