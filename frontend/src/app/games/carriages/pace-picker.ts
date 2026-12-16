import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Carriages } from './carriages';
import { Pace } from './protocol';

/** Lets hosts choose how long the rounds are. */
@Component({
  selector: 'app-pace-picker',
  template: `
    <section class="panel">
      <fieldset>
        <legend class="panel-title">Gesprächszeit</legend>
        @for (pace of paces; track pace.id) {
          <label class="flex min-h-8 items-center gap-3">
            <input
              type="radio"
              name="pace"
              class="accent-lamp size-4 shrink-0"
              [value]="pace.id"
              [checked]="pace.id === game.state()?.pace"
              (change)="game.send({ type: 'setPace', pace: pace.id })"
            />
            <span>{{ pace.text }}</span>
          </label>
        }
      </fieldset>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacePicker {
  protected readonly game = inject(Carriages);

  protected readonly paces: { id: Pace; text: string }[] = [
    { id: 'short', text: 'Kurz, für eine schnelle Partie' },
    { id: 'normal', text: 'Normal, erste Runde 4 bis 5 Minuten' },
    { id: 'long', text: 'Lang, für ausführliche Gespräche' },
  ];
}
