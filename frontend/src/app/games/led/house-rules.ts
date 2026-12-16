import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Led } from './led';
import { Rules } from './protocol';

/** What leaders can change about a game before it starts. */
@Component({
  selector: 'app-house-rules',
  template: `
    <fieldset class="mt-4">
      <legend class="font-semibold">Hausregeln</legend>
      @for (rule of rules(); track rule.key) {
        <label class="flex min-h-8 items-center gap-2">
          <input
            type="checkbox"
            class="accent-lamp size-4 shrink-0"
            [checked]="rule.on"
            (change)="toggle(rule.key)"
          />
          <span>{{ rule.text }}</span>
        </label>
      }
    </fieldset>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseRules {
  private readonly led = inject(Led);

  protected readonly rules = computed(() => {
    const rules = this.led.state()?.rules;
    return [
      { key: 'talks' as const, text: 'Nebenräume für private Gespräche', on: rules?.talks },
      { key: 'reveal' as const, text: 'Rolle beim Ausscheiden aufdecken', on: rules?.reveal },
      { key: 'ghostVote' as const, text: 'Eine letzte Stimme nach dem Aus', on: rules?.ghostVote },
    ];
  });

  protected toggle(key: Exclude<keyof Rules, 'vote'>): void {
    const rules = this.led.state()?.rules;
    if (rules) this.led.send({ type: 'setRules', rules: { ...rules, [key]: !rules[key] } });
  }
}
