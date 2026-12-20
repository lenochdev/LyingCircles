import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { Rules } from './protocol';
import { decimal } from './votes';

/** What leaders can change about a game before it starts. */
@Component({
  selector: 'app-house-rules',
  imports: [TranslatePipe],
  template: `
    <section class="panel" aria-labelledby="house-rules-title">
      <h2 id="house-rules-title" class="panel-title">
        {{ 'games.led.houseRules.title' | translate }}
      </h2>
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
      @if (led.byNomination() && current()?.clockwise) {
        <label class="mt-1 flex items-center gap-3">
          <span class="flex-1">{{ 'games.led.houseRules.seconds' | translate }}</span>
          <select class="field w-auto" (change)="setSeconds($event)">
            @for (seconds of times(); track seconds) {
              <option [value]="seconds" [selected]="seconds === (current()?.voteSeconds ?? 0)">
                {{
                  seconds
                    ? ('games.led.houseRules.secondsValue'
                      | translate: { n: decimal(seconds, i18n.lang()) })
                    : ('games.led.houseRules.noClock' | translate)
                }}
              </option>
            }
          </select>
        </label>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseRules {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  protected readonly i18n = inject(I18n);
  protected readonly decimal = decimal;

  /**
   * Changed right away, so that the next change does not undo one that is on its way,
   * and back to the state of the server if it refuses one.
   */
  protected readonly current = linkedSignal(() => {
    this.store.refused();
    return this.led.state()?.rules;
  });

  /** By hand, or a time per seat; the leaders can change it during the game as well. */
  protected readonly times = computed(() => {
    const base = [0, 1, 1.5, 2, 2.5, 3];
    const current = this.current()?.voteSeconds ?? 0;
    return base.includes(current) ? base : [...base, current].sort((a, b) => a - b);
  });

  protected readonly rules = computed(() => {
    const rules = this.current();
    const t = (key: string) => this.i18n.t(`games.led.houseRules.${key}`);
    return [
      { key: 'talks' as const, text: t('talks'), on: rules?.talks },
      { key: 'reveal' as const, text: t('reveal'), on: rules?.reveal },
      { key: 'ghostVote' as const, text: t('ghostVote'), on: rules?.ghostVote },
      { key: 'travellers' as const, text: t('travellers'), on: rules?.travellers },
      { key: 'hideRoles' as const, text: t('hideRoles'), on: rules?.hideRoles },
      { key: 'hideSides' as const, text: t('hideSides'), on: rules?.hideSides },
      { key: 'bluffs' as const, text: t('bluffs'), on: rules?.bluffs },
      ...(this.led.byNomination()
        ? [{ key: 'clockwise' as const, text: t('clockwise'), on: rules?.clockwise }]
        : []),
    ];
  });

  protected toggle(key: Exclude<keyof Rules, 'vote' | 'voteSeconds'>): void {
    const rules = this.current();
    if (rules) this.change({ [key]: !rules[key] });
  }

  protected setSeconds(event: Event): void {
    this.change({ voteSeconds: Number((event.target as HTMLSelectElement).value) });
  }

  private change(part: Partial<Rules>): void {
    const old = this.current();
    if (!old) return;
    const rules = { ...old, ...part };
    if (part.clockwise && rules.voteSeconds === undefined) rules.voteSeconds = 2;
    this.current.set(rules);
    this.led.send({ type: 'setRules', rules });
  }
}
