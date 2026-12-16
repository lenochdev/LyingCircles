import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { VotePolicy } from './protocol';

const AS_VOTED = 'as-voted';

/** Exceptions from the rules of a vote, for roles that need them. */
@Component({
  selector: 'app-vote-settings',
  imports: [ReactiveFormsModule, Toggle],
  template: `
    @if (led.byNomination() || quiet()) {
      <details>
        <summary class="font-medium">
          Abstimmungen anpassen
          @if (changed()) {
            <span class="text-lamp text-sm font-normal">geändert</span>
          }
        </summary>
        <div class="mt-3 space-y-3">
          @if (led.byNomination()) {
            <app-toggle
              text="Verdeckt abstimmen"
              hint="Nur du siehst, wer die Hand hebt und wie es ausgeht."
              [on]="policy().blind"
              (toggled)="change({ blind: $event })"
            />
            <app-toggle
              text="Nur die Spielleitung nominiert"
              [on]="policy().storytellerOnly"
              (toggled)="change({ storytellerOnly: $event })"
            />
            <app-toggle
              text="Ausgeschiedene stimmen unbegrenzt mit"
              [on]="policy().freeDeadVotes"
              (toggled)="change({ freeDeadVotes: $event })"
            />
            <app-toggle
              text="Wer noch im Spiel ist, stimmt nicht ab"
              [on]="policy().aliveCannotVote"
              (toggled)="change({ aliveCannotVote: $event })"
            />
            <label class="flex items-center gap-3">
              <span class="flex-1">Nötige Stimmen</span>
              <select class="field w-auto" (change)="setMinimum($event)">
                <option value="0" [selected]="!policy().minVotes">Die Hälfte</option>
                @for (person of led.players(); track person.id) {
                  <option [value]="$index + 1" [selected]="policy().minVotes === $index + 1">
                    {{ $index + 1 }}
                  </option>
                }
              </select>
            </label>
            <p class="text-muted text-sm text-pretty">
              Verdeckt und „Nötige Stimmen“ gelten ab der nächsten Nominierung.
            </p>
          }
          @if (quiet()) {
            <label class="block text-sm">
              <span class="mb-1 block">Wen es heute trifft</span>
              <select class="field" (change)="overrule($event)">
                <option [value]="asVoted" [selected]="overruled() === undefined">
                  Wie abgestimmt
                </option>
                <option value="" [selected]="overruled() === ''">Niemanden</option>
                @for (person of led.players(); track person.id) {
                  <option [value]="person.id" [selected]="overruled() === person.id">
                    {{ person.name }}
                  </option>
                }
              </select>
            </label>
            @if (led.byNomination()) {
              <form class="grid grid-cols-2 gap-2" [formGroup]="form" (submit)="nominate($event)">
                <label class="block text-sm">
                  <span class="mb-1 block">Nominiert von</span>
                  <select class="field" formControlName="by">
                    <option value="">Spielleitung</option>
                    @for (person of led.players(); track person.id) {
                      <option [value]="person.id">{{ person.name }}</option>
                    }
                  </select>
                </label>
                <label class="block text-sm">
                  <span class="mb-1 block">Nominiert wird</span>
                  <select class="field" formControlName="target">
                    <option value="">Spielleitung</option>
                    @for (person of led.players(); track person.id) {
                      <option [value]="person.id">{{ person.name }}</option>
                    }
                  </select>
                </label>
                <button class="btn col-span-2">Nominierung eintragen</button>
              </form>
            }
          }
        </div>
      </details>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteSettings {
  protected readonly led = inject(Led);

  protected readonly asVoted = AS_VOTED;
  protected readonly form = new FormGroup({
    by: new FormControl('', { nonNullable: true }),
    target: new FormControl('', { nonNullable: true }),
  });

  /** Changed right away, so that the next change does not undo one that is on its way. */
  protected readonly policy = linkedSignal<VotePolicy>(() => this.led.state()?.votePolicy ?? {});
  /** Whom the leaders have chosen instead of the votes, '' for nobody. */
  protected readonly overruled = computed(() => {
    const state = this.led.state();
    return state?.candidateSet ? (state.candidate ?? '') : undefined;
  });
  protected readonly changed = computed(
    () => this.overruled() !== undefined || Object.values(this.policy()).some(Boolean),
  );
  /** Whether it is day and nobody votes. */
  protected readonly quiet = computed(
    () => this.led.state()?.phase === 'day' && !this.led.vote() && !this.led.poll(),
  );

  protected change(part: VotePolicy): void {
    const votePolicy = { ...this.policy(), ...part };
    this.policy.set(votePolicy);
    this.led.send({ type: 'setVotePolicy', votePolicy });
  }

  protected setMinimum(event: Event): void {
    this.change({ minVotes: Number((event.target as HTMLSelectElement).value) });
  }

  protected overrule(event: Event): void {
    const target = (event.target as HTMLSelectElement).value;
    const clear = target === AS_VOTED;
    this.led.send({ type: 'setCandidate', target: clear ? '' : target, clear });
  }

  protected nominate(event: Event): void {
    event.preventDefault();
    this.led.send({ type: 'nominate', ...this.form.getRawValue() });
    this.form.reset();
  }
}
