import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalPipe, Text } from '../../core/i18n';
import { Led } from './led';
import { PeoplePicker } from './people-picker';

type Answers = 'alive' | 'people' | 'own';

/** Lets leaders put any question to the vote. */
@Component({
  selector: 'app-question-form',
  imports: [LocalPipe, PeoplePicker, ReactiveFormsModule, TranslatePipe],
  template: `
    <details>
      <summary class="font-medium">{{ 'games.led.questionForm.title' | translate }}</summary>
      <form class="mt-3 space-y-3" [formGroup]="form" (submit)="ask($event)">
        <label class="block text-sm">
          <span class="mb-1 block">{{ 'games.led.questionForm.question' | translate }}</span>
          <input
            class="field"
            formControlName="text"
            maxlength="200"
            autocomplete="off"
            [placeholder]="'games.led.questionForm.example' | translate"
          />
        </label>
        <label class="block text-sm">
          <span class="mb-1 block">{{ 'games.led.questionForm.answers' | translate }}</span>
          <select class="field" formControlName="answers">
            <option value="alive">{{ 'games.led.questionForm.alive' | translate }}</option>
            <option value="people">{{ 'games.led.questionForm.people' | translate }}</option>
            <option value="own">{{ 'games.led.questionForm.own' | translate }}</option>
          </select>
        </label>
        @switch (form.controls.answers.value) {
          @case ('people') {
            <app-people-picker
              [legend]="'games.led.questionForm.candidates' | translate"
              [(chosen)]="people"
            />
          }
          @case ('own') {
            <label class="block text-sm">
              <span class="mb-1 block">{{ 'games.led.questionForm.perLine' | translate }}</span>
              <textarea class="field" rows="3" formControlName="own"></textarea>
            </label>
          }
        }
        <label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" class="accent-lamp size-4 shrink-0" formControlName="allowDead" />
          {{ 'games.led.questionForm.allowDead' | translate }}
        </label>
        <div role="alert" class="text-evil text-sm empty:hidden">{{ problem() | local }}</div>
        <button class="btn w-full">{{ 'games.led.questionForm.ask' | translate }}</button>
      </form>
    </details>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionForm {
  private readonly led = inject(Led);

  protected readonly form = new FormGroup({
    text: new FormControl('', { nonNullable: true }),
    answers: new FormControl<Answers>('alive', { nonNullable: true }),
    own: new FormControl('', { nonNullable: true }),
    allowDead: new FormControl(true, { nonNullable: true }),
  });
  protected readonly people = signal<ReadonlySet<string>>(new Set());
  /** What is wrong. It follows the language of the page. */
  protected readonly problem = signal<Text | null>(null);

  protected ask(event: Event): void {
    event.preventDefault();
    const { text, answers, allowDead } = this.form.getRawValue();
    const options = this.options();
    if (!text.trim()) return this.problem.set({ key: 'games.led.questionForm.noQuestion' });
    if (answers !== 'alive' && options.length < 2) {
      return this.problem.set({ key: 'games.led.questionForm.twoAnswers' });
    }
    if (options.length > 20) {
      return this.problem.set({ key: 'server.led.tooManyOptions' });
    }
    if (options.some((option) => [...option].length > 60)) {
      return this.problem.set({ key: 'server.led.badOption' });
    }
    this.problem.set(null);
    this.led.send({ type: 'openPoll', text, options, allowDead });
    this.form.reset();
    this.people.set(new Set());
  }

  private options(): string[] {
    const { answers, own } = this.form.getRawValue();
    switch (answers) {
      case 'people': {
        const active = new Set(this.led.players().map((player) => player.id));
        return [...this.people()].filter((id) => active.has(id));
      }
      case 'own':
        return [
          ...new Set(
            own
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
          ),
        ];
      case 'alive':
        return [];
    }
  }
}
