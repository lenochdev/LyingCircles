import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { Led } from './led';

/** Lets leaders tick any of the players. */
@Component({
  selector: 'app-people-picker',
  template: `
    <fieldset class="grid grid-cols-2 gap-x-3">
      <legend class="text-muted mb-1 text-sm text-pretty">{{ legend() }}</legend>
      @for (person of led.players(); track person.id) {
        <label class="flex min-h-8 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            class="accent-lamp size-4 shrink-0"
            [checked]="chosen().has(person.id)"
            (change)="toggle(person.id)"
          />
          <span class="min-w-0 truncate">{{ person.name }}</span>
        </label>
      }
    </fieldset>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeoplePicker {
  protected readonly led = inject(Led);

  readonly legend = input.required<string>();
  readonly chosen = model.required<ReadonlySet<string>>();

  protected toggle(id: string): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
