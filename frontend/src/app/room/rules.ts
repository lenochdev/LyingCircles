import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideBookOpen } from '@lucide/angular';
import { Menu } from './menu';

/**
 * The rules of a game in a few sentences, behind a book on the right edge of the
 * board. The content may add more.
 */
@Component({
  selector: 'app-rules',
  imports: [Menu],
  template: `
    <app-menu name="rules" edge="right" [label]="title()" [icon]="icon">
      <!-- Something to focus, so that the text scrolls with the keyboard too. -->
      <div role="region" tabindex="0" class="rounded" [attr.aria-label]="title()">
        <p class="text-pretty">{{ intro() }}</p>
        <ul class="mt-3 list-disc space-y-1 pl-5 text-sm">
          @for (rule of rules(); track $index) {
            <li class="text-pretty">{{ rule }}</li>
          }
        </ul>
        <ng-content />
      </div>
    </app-menu>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rules {
  readonly title = input.required<string>();
  readonly intro = input.required<string>();
  readonly rules = input.required<string[]>();

  protected readonly icon = LucideBookOpen;
}
