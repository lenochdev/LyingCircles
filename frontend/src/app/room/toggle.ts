import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RoomStore } from '../core/room-store';

/** A checkbox with its text, and optionally an explanation below. */
@Component({
  selector: 'app-toggle',
  template: `
    <label class="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        class="accent-lamp mt-1 size-4 shrink-0"
        [checked]="shown()"
        (change)="toggle()"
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
  private readonly store = inject(RoomStore);

  readonly text = input.required<string>();
  readonly hint = input('');
  readonly on = input.required<boolean | undefined>();
  readonly toggled = output<boolean>();

  /** Changed at once by a click, and back to on if the server refuses it. */
  protected readonly shown = linkedSignal(() => {
    this.store.refused();
    return !!this.on();
  });

  protected toggle(): void {
    const on = !this.shown();
    this.shown.set(on);
    this.toggled.emit(on);
  }
}
