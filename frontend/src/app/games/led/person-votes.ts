import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { Player, VoteRights } from './protocol';

/** Stands for the number of nominations that everybody has. */
const USUAL = -1;

/** Exceptions from the usual rules about who can vote and nominate. */
@Component({
  selector: 'app-person-votes',
  imports: [Toggle],
  template: `
    @if (fields().length) {
      <details>
        <summary class="font-medium">Stimmrecht von {{ person().name }}</summary>
        <div class="mt-3 space-y-3">
          @for (field of fields(); track field.key) {
            <label class="flex items-center gap-3 text-sm">
              <span class="flex-1">{{ field.text }}</span>
              <select class="field w-auto" (change)="choose(field.key, $event)">
                @if (field.usual) {
                  <option [value]="usual" [selected]="field.value === usual">Wie üblich</option>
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
              text="Darf immer abstimmen"
              hint="Auch nach dem Aus, ohne eine Stimme zu verbrauchen."
              [on]="person().freeVote"
              (toggled)="change({ freeVote: $event })"
            />
            <app-toggle
              text="Braucht auch im Spiel eine Stimme"
              hint="Nur wer Stimmen übrig hat, kann dann die Hand heben."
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

  readonly person = input.required<Player>();

  protected readonly usual = USUAL;
  protected readonly fields = computed(() => {
    const person = this.person();
    const left = {
      key: 'left' as const,
      text: 'Stimmen übrig',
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
              text: 'Die Hand zählt',
              options: range(-5, 10),
              usual: false,
              value: person.voteWeight ?? 1,
            },
            {
              key: 'nominations' as const,
              text: 'Nominierungen am Tag',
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
