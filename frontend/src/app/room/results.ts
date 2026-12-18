import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export interface Result {
  title: string;
  lines: string[];
}

/** What has happened so far, e.g. how the votes went. */
@Component({
  selector: 'app-results',
  imports: [TranslatePipe],
  template: `
    @if (results().length) {
      <section class="panel" aria-labelledby="results-title">
        <h2 id="results-title" class="panel-title">
          {{ title() ?? ('room.results.votes' | translate) }}
        </h2>
        <ul class="space-y-2">
          @for (result of results(); track $index) {
            <li>
              <span class="font-medium">{{ result.title }}</span>
              @for (line of result.lines; track $index) {
                <span class="text-muted block text-sm">{{ line }}</span>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Results {
  /** Votes by default. */
  readonly title = input<string>();
  readonly results = input.required<Result[]>();
}
