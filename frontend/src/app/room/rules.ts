import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The rules of a game in a few sentences. The content may add more. */
@Component({
  selector: 'app-rules',
  template: `
    <details class="panel">
      <summary class="text-lg font-semibold">{{ title() }}</summary>
      <p class="mt-3 text-pretty">{{ intro() }}</p>
      <ul class="mt-3 list-disc space-y-1 pl-5 text-sm">
        @for (rule of rules(); track $index) {
          <li class="text-pretty">{{ rule }}</li>
        }
      </ul>
      <ng-content />
    </details>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rules {
  readonly title = input.required<string>();
  readonly intro = input.required<string>();
  readonly rules = input.required<string[]>();
}
