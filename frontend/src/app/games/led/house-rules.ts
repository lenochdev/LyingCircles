import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { Rules } from './protocol';
import { VoteSpeed } from './vote-speed';

/**
 * What leaders can change about a game: the rules before it starts, and during it
 * what they may do themselves and the time per seat in a vote around the circle.
 */
@Component({
  selector: 'app-house-rules',
  imports: [TranslatePipe, VoteSpeed],
  template: `
    @if (lobby() || led.running()) {
      <section class="panel" aria-labelledby="house-rules-title">
        <h2 id="house-rules-title" class="panel-title">
          {{ 'games.led.houseRules.title' | translate }}
        </h2>
        @for (rule of shown(); track rule.key) {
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
        @if (clock()) {
          <app-vote-speed class="mt-2" />
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseRules {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly lobby = computed(() => this.store.state()?.stage === 'lobby');
  /** Whether hands are counted around the circle, with a time per seat. */
  protected readonly clock = computed(() => this.led.byNomination() && !!this.current()?.clockwise);

  /**
   * Changed right away, so that the next change does not undo one that is on its way,
   * and back to the state of the server if it refuses one.
   */
  protected readonly current = linkedSignal(() => {
    this.store.refused();
    return this.led.state()?.rules;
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
      // These two only let the game masters do something, also during the game.
      { key: 'showNotes' as const, text: t('showNotes'), on: rules?.showNotes, anytime: true },
      { key: 'showRoles' as const, text: t('showRoles'), on: rules?.showRoles, anytime: true },
    ];
  });
  protected readonly shown = computed(() =>
    this.lobby() ? this.rules() : this.rules().filter((rule) => rule.anytime),
  );

  protected toggle(key: Exclude<keyof Rules, 'vote' | 'voteSeconds'>): void {
    const rules = this.current();
    if (rules) this.change({ [key]: !rules[key] });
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
