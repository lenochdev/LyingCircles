import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { VotePolicy } from './protocol';

const AS_VOTED = 'as-voted';

/** Exceptions from the rules of a vote, for roles that need them. */
@Component({
  selector: 'app-vote-settings',
  imports: [ReactiveFormsModule, Toggle, TranslatePipe],
  template: `
    @if (led.byNomination() || quiet()) {
      <details>
        <summary class="font-medium">
          {{ 'games.led.voteSettings.title' | translate }}
          @if (changed()) {
            <span class="text-lamp text-sm font-normal">{{
              'games.led.voteSettings.changed' | translate
            }}</span>
          }
        </summary>
        <div class="mt-3 space-y-3">
          @if (led.byNomination()) {
            <app-toggle
              [text]="'games.led.voteSettings.blind' | translate"
              [hint]="'games.led.voteSettings.blindHint' | translate"
              [on]="policy().blind"
              (toggled)="change({ blind: $event })"
            />
            <app-toggle
              [text]="'games.led.voteSettings.leaderOnly' | translate"
              [on]="policy().storytellerOnly"
              (toggled)="change({ storytellerOnly: $event })"
            />
            <app-toggle
              [text]="'games.led.voteSettings.freeDead' | translate"
              [on]="policy().freeDeadVotes"
              (toggled)="change({ freeDeadVotes: $event })"
            />
            <app-toggle
              [text]="'games.led.voteSettings.aliveCannot' | translate"
              [on]="policy().aliveCannotVote"
              (toggled)="change({ aliveCannotVote: $event })"
            />
            <label class="flex items-center gap-3">
              <span class="flex-1">{{ 'games.led.voteSettings.needed' | translate }}</span>
              <select class="field w-auto" (change)="setMinimum($event)">
                <option value="0" [selected]="!policy().minVotes">
                  {{ 'games.led.voteSettings.half' | translate }}
                </option>
                @for (person of led.players(); track person.id) {
                  <option [value]="$index + 1" [selected]="policy().minVotes === $index + 1">
                    {{ $index + 1 }}
                  </option>
                }
              </select>
            </label>
            <p class="text-muted text-sm text-pretty">
              {{ 'games.led.voteSettings.later' | translate }}
            </p>
          }
          @if (quiet()) {
            <label class="block text-sm">
              <span class="mb-1 block">{{ 'games.led.voteSettings.today' | translate }}</span>
              <select class="field" (change)="overrule($event)">
                <option [value]="asVoted" [selected]="overruled() === undefined">
                  {{ 'games.led.voteSettings.asVoted' | translate }}
                </option>
                <option value="" [selected]="overruled() === ''">
                  {{ 'games.led.voteSettings.nobody' | translate }}
                </option>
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
                  <span class="mb-1 block">{{ 'games.led.voteSettings.by' | translate }}</span>
                  <select class="field" formControlName="by">
                    <option value="">{{ 'games.led.voteSettings.leader' | translate }}</option>
                    @for (person of led.players(); track person.id) {
                      <option [value]="person.id">{{ person.name }}</option>
                    }
                  </select>
                </label>
                <label class="block text-sm">
                  <span class="mb-1 block">{{ 'games.led.voteSettings.target' | translate }}</span>
                  <select class="field" formControlName="target">
                    <option value="">{{ 'games.led.voteSettings.leader' | translate }}</option>
                    @for (person of led.players(); track person.id) {
                      <option [value]="person.id">{{ person.name }}</option>
                    }
                  </select>
                </label>
                <button class="btn col-span-2">
                  {{ 'games.led.voteSettings.add' | translate }}
                </button>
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
