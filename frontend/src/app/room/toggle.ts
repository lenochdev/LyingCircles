import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** A checkbox with its text, and optionally an explanation below. */
@Component({
  selector: 'app-toggle',
  template: `
    <label class="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        class="accent-lamp mt-1 size-4 shrink-0"
        [checked]="on()"
        (change)="toggled.emit(!on())"
      />
      <span class="min-w-0">
        {{ text() }}
        @if (hint()) {
          <span class="text-muted block text-sm text-pretty">{{ hint() }}</span>
        }
      </span>
    </label>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Toggle {
  readonly text = input.required<string>();
  readonly hint = input('');
  readonly on = input.required<boolean | undefined>();
  readonly toggled = output<boolean>();
}
