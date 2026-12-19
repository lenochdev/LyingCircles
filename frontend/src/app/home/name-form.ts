import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalPipe, Text } from '../core/i18n';
import { readStorage, writeStorage } from '../core/storage';

const NAME_KEY = 'lying-circles:name';

/** Asks for a name and remembers it for the next room. */
@Component({
  selector: 'app-name-form',
  imports: [LocalPipe, ReactiveFormsModule, TranslatePipe],
  template: `
    <form (submit)="submit($event)" class="space-y-3">
      <label class="block">
        <span class="mb-1 block font-medium">{{ 'home.nameForm.name' | translate }}</span>
        <input class="field" [formControl]="name" maxlength="24" autocomplete="nickname" required />
      </label>
      <button class="btn btn-primary w-full" [disabled]="busy()">{{ action() }}</button>
      <p role="alert" class="text-evil empty:hidden">{{ error() | local }}</p>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NameForm {
  readonly action = input.required<string>();
  readonly busy = input(false);
  readonly error = input<Text | null>(null);
  readonly named = output<string>();

  protected readonly name = new FormControl(readStorage(NAME_KEY) ?? '', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.name.invalid || this.busy()) return;
    const name = this.name.value.trim();
    writeStorage(NAME_KEY, name);
    this.named.emit(name);
  }
}
