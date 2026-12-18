import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { Player, VoteRights } from './protocol';

/** Stands for the number of nominations that everybody has. */
const USUAL = -1;

/** Exceptions from the usual rules about who can vote and nominate. */
@Component({
  selector: 'app-person-votes',
  imports: [Toggle, TranslatePipe],
  template: `
    @if (fields().length) {
      <details>
        <summary class="font-medium">
          {{ 'games.led.personVotes.title' | translate: { name: person().name } }}
        </summary>
        <div class="mt-3 space-y-3">
          @for (field of fields(); track field.key) {
            <label class="flex items-center gap-3 text-sm">
              <span class="flex-1">{{ field.text }}</span>
              <select class="field w-auto" (change)="choose(field.key, $event)">
                @if (field.usual) {
                  <option [value]="usual" [selected]="field.value === usual">
                    {{ 'games.led.personVotes.usual' | translate }}
                  </option>
                }
                @for (option of field.options; track option) {
                  <option [value]="option" [selected]="option === field.value">
                    {{ option }}
                  </option>
                }
              </select>
            </label>
          }
          @if (led.byNomination()) {
            <app-toggle
              [text]="'games.led.personVotes.freeVote' | translate"
              [hint]="'games.led.personVotes.freeVoteHint' | translate"
              [on]="person().freeVote"
              (toggled)="change({ freeVote: $event })"
            />
            <app-toggle
              [text]="'games.led.personVotes.needsToken' | translate"
              [hint]="'games.led.personVotes.needsTokenHint' | translate"
              [on]="person().needsVoteToken"
              (toggled)="change({ needsVoteToken: $event })"
            />
          }
        </div>
      </details>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonVotes {
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  readonly person = input.required<Player>();

  protected readonly usual = USUAL;
  protected readonly fields = computed(() => {
    const person = this.person();
    const t = (key: string) => this.i18n.t(`games.led.personVotes.${key}`);
    const left = {
      key: 'left' as const,
      text: t('left'),
      options: range(0, 5),
      usual: false,
      value: person.ghostVotes,
    };
    return [
      ...(!person.alive || person.needsVoteToken ? [left] : []),
      ...(this.led.byNomination()
        ? [
            {
              key: 'weight' as const,
              text: t('weight'),
              options: range(-5, 10),
              usual: false,
              value: person.voteWeight ?? 1,
            },
            {
              key: 'nominations' as const,
              text: t('nominations'),
              options: range(0, 10),
              usual: true,
              value: person.maxNominations ?? USUAL,
            },
          ]
        : []),
    ];
  });

  protected choose(key: 'left' | 'weight' | 'nominations', event: Event): void {
    const target = this.person().id;
    const value = Number((event.target as HTMLSelectElement).value);
    switch (key) {
      case 'left':
        return this.led.send({ type: 'setGhostVotes', target, count: value });
      case 'weight':
        return this.led.send({ type: 'setVoteWeight', target, weight: value });
      case 'nominations':
        return this.change({ maxNominations: value });
    }
  }

  protected change(rights: VoteRights): void {
    this.led.send({ type: 'setPlayerVote', target: this.person().id, ...rights });
  }
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
