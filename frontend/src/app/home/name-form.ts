import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

const NAME_KEY = 'lying-circles:name';

/** Asks for a name and remembers it for the next room. */
@Component({
  selector: 'app-name-form',
  imports: [ReactiveFormsModule],
  template: `
    <form (submit)="submit($event)" class="space-y-3">
      <label class="block">
        <span class="mb-1 block font-medium">Dein Name</span>
        <input class="field" [formControl]="name" maxlength="24" autocomplete="nickname" required />
      </label>
      <button class="btn btn-primary w-full" [disabled]="busy()">{{ action() }}</button>
      <p role="alert" class="text-evil empty:hidden">{{ error() }}</p>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NameForm {
  readonly action = input.required<string>();
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly named = output<string>();

  protected readonly name = new FormControl(localStorage.getItem(NAME_KEY) ?? '', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.name.invalid || this.busy()) return;
    const name = this.name.value.trim();
    localStorage.setItem(NAME_KEY, name);
    this.named.emit(name);
  }
}
