import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Led } from './led';
import { PeoplePicker } from './people-picker';

type Answers = 'alive' | 'people' | 'own';

/** Lets leaders put any question to the vote. */
@Component({
  selector: 'app-question-form',
  imports: [PeoplePicker, ReactiveFormsModule],
  template: `
    <details>
      <summary class="font-medium">Eine Frage zur Wahl stellen</summary>
      <form class="mt-3 space-y-3" [formGroup]="form" (submit)="ask($event)">
        <label class="block text-sm">
          <span class="mb-1 block">Frage</span>
          <input
            class="field"
            formControlName="text"
            maxlength="200"
            autocomplete="off"
            placeholder="z. B. Wer soll uns anführen?"
          />
        </label>
        <label class="block text-sm">
          <span class="mb-1 block">Antworten</span>
          <select class="field" formControlName="answers">
            <option value="alive">Alle, die noch im Spiel sind</option>
            <option value="people">Bestimmte Personen</option>
            <option value="own">Eigene Antworten</option>
          </select>
        </label>
        @switch (form.controls.answers.value) {
          @case ('people') {
            <app-people-picker legend="Wer zur Wahl steht" [(chosen)]="people" />
          }
          @case ('own') {
            <label class="block text-sm">
              <span class="mb-1 block">Eine Antwort je Zeile</span>
              <textarea class="field" rows="3" formControlName="own"></textarea>
            </label>
          }
        }
        <label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" class="accent-lamp size-4 shrink-0" formControlName="allowDead" />
          Ausgeschiedene stimmen mit, ohne eine Stimme zu verbrauchen
        </label>
        <div role="alert" class="text-evil text-sm empty:hidden">{{ problem() }}</div>
        <button class="btn w-full">Zur Wahl stellen</button>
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
  protected readonly problem = signal('');

  protected ask(event: Event): void {
    event.preventDefault();
    const { text, answers, allowDead } = this.form.getRawValue();
    const options = this.options();
    if (!text.trim()) return this.problem.set('Schreib zuerst eine Frage.');
    if (answers !== 'alive' && options.length < 2) {
      return this.problem.set('Es braucht mindestens zwei Antworten.');
    }
    this.problem.set('');
    this.led.send({ type: 'openPoll', text, options, allowDead });
    this.form.reset();
    this.people.set(new Set());
  }

  private options(): string[] {
    const { answers, own } = this.form.getRawValue();
    switch (answers) {
      case 'people':
        return [...this.people()];
      case 'own':
        return own
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
      case 'alive':
        return [];
    }
  }
}
