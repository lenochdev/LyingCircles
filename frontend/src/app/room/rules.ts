import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { LucideBookOpen, LucideChevronDown } from '@lucide/angular';
import { RoomStore } from '../core/room-store';
import { isTall, isWide } from './wide';

/**
 * The rules of a game in a few sentences. The content may add more. On wide
 * screens they fill what the panels above leave free, but always some of it.
 */
@Component({
  selector: 'app-rules',
  imports: [LucideBookOpen, LucideChevronDown],
  template: `
    <div
      class="bg-panel flex flex-col rounded-xl"
      [class]="open() ? 'lg:min-h-2/5 lg:flex-1' : 'lg:shrink-0'"
    >
      <h2 id="rules-title" class="text-lg font-semibold">
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-xl p-4 text-left"
          aria-controls="rules-text"
          [attr.aria-expanded]="open()"
          (click)="open.set(!open())"
        >
          <svg lucideBookOpen size="20" class="shrink-0"></svg>
          <span class="flex-1 text-pretty">{{ title() }}</span>
          <!-- Lucide replaces all classes that do not come through its own input. -->
          <svg lucideChevronDown [class]="open() ? 'shrink-0 rotate-180' : 'shrink-0'"></svg>
        </button>
      </h2>
      <div
        id="rules-text"
        role="region"
        aria-labelledby="rules-title"
        tabindex="0"
        class="min-h-0 overflow-y-auto rounded-b-xl px-4 pb-4"
        [hidden]="!open()"
      >
        <p class="text-pretty">{{ intro() }}</p>
        <ul class="mt-3 list-disc space-y-1 pl-5 text-sm">
          @for (rule of rules(); track $index) {
            <li class="text-pretty">{{ rule }}</li>
          }
        </ul>
        <ng-content />
      </div>
    </div>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rules {
  readonly title = input.required<string>();
  readonly intro = input.required<string>();
  readonly rules = input.required<string[]>();

  protected readonly open = signal(isWide() && (isTall() || !inject(RoomStore).isLeader()));
}
