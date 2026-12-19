import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { MarkerText, SeatMarkers } from './seat-markers';

/** Whose reminders are being changed. */
export interface MarkerTarget {
  name: string;
  own: boolean;
  markers: SeatMarkers;
}

/** The longest reminder, as the server allows it. */
const MAX_TEXT = 40;

/**
 * A dialog to put reminders by somebody, from the roles or in your own words,
 * and to take them away again.
 */
@Component({
  selector: 'app-marker-picker',
  imports: [ReactiveFormsModule, TranslatePipe],
  template: `
    <dialog
      #dialog
      class="bg-panel text-ink m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,100vw-2rem)] overflow-y-auto rounded-xl p-4 backdrop:bg-black/60"
      aria-labelledby="marker-picker-title"
      (close)="closed.emit()"
    >
      @if (target(); as target) {
        <h2
          id="marker-picker-title"
          class="text-lg font-semibold text-balance outline-none"
          tabindex="-1"
          autofocus
        >
          @if (target.own) {
            {{ 'room.markerPicker.own' | translate }}
          } @else {
            {{ 'room.markerPicker.title' | translate: { name: target.name } }}
          }
        </h2>
        <p class="text-muted mt-1 text-sm text-pretty">
          {{
            (target.markers.sharable ? 'room.markerPicker.shared' : 'room.markerPicker.private')
              | translate
          }}
        </p>
        @if (target.markers.list.length) {
          <ul class="mt-3 flex flex-wrap gap-2">
            @for (marker of target.markers.list; track $index) {
              <li>
                @if (marker.remove) {
                  <button
                    type="button"
                    class="btn min-h-8 py-1 text-sm"
                    [class.text-good]="marker.tone === 'good'"
                    [class.text-evil]="marker.tone === 'evil'"
                    [attr.aria-label]="
                      'room.markerPicker.remove' | translate: { marker: marker.text }
                    "
                    (click)="marker.remove()"
                  >
                    {{ marker.text }}
                    @if (marker.shared) {
                      <span class="text-lamp font-normal">{{
                        'room.markerPicker.forAll' | translate
                      }}</span>
                    }
                    <span aria-hidden="true">×</span>
                  </button>
                } @else {
                  <span
                    class="border-line inline-flex min-h-8 items-center rounded-lg border px-3 text-sm"
                    >{{ marker.text }}</span
                  >
                }
              </li>
            }
          </ul>
        }
        @if (target.markers.add) {
          @if (target.markers.sharable) {
            <label class="mt-3 flex min-h-8 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" class="accent-lamp size-4 shrink-0" [formControl]="shared" />
              {{ 'room.markerPicker.share' | translate }}
            </label>
          }
          @for (group of target.markers.suggestions; track group.name) {
            <section class="mt-3" [attr.aria-label]="group.name">
              <h3
                class="text-muted mb-1 text-sm"
                [class.text-good]="group.tone === 'good'"
                [class.text-evil]="group.tone === 'evil'"
                aria-hidden="true"
              >
                {{ group.name }}
              </h3>
              <div class="flex flex-wrap gap-2">
                @for (item of group.items; track item.text) {
                  <button type="button" class="btn min-h-8 py-1 text-sm" (click)="put(item)">
                    {{ item.text }}
                  </button>
                }
              </div>
            </section>
          }
          <form class="mt-4 flex gap-2" (submit)="write($event)">
            <input
              class="field"
              [formControl]="text"
              [maxlength]="max"
              autocomplete="off"
              [attr.aria-label]="'room.markerPicker.field' | translate"
              [placeholder]="'room.markerPicker.example' | translate"
            />
            <button class="btn">{{ 'room.markerPicker.put' | translate }}</button>
          </form>
        }
        <div class="mt-4 flex">
          <button type="button" class="btn btn-quiet" (click)="close()">
            {{ 'room.tokenPicker.close' | translate }}
          </button>
        </div>
      }
    </dialog>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkerPicker {
  /** The reminders to change, or nothing while the dialog is closed. */
  readonly target = input<MarkerTarget | null>(null);
  readonly closed = output<void>();

  protected readonly max = MAX_TEXT;
  protected readonly text = new FormControl('', { nonNullable: true });
  protected readonly shared = new FormControl(false, { nonNullable: true });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterRenderEffect(() => {
      const target = this.target();
      const dialog = this.dialog().nativeElement;
      if (target && !dialog.open) {
        this.text.reset();
        this.shared.reset();
        dialog.showModal();
      } else if (!target && dialog.open) {
        dialog.close();
      }
      if (!target) {
        this.text.reset();
        this.shared.reset();
      }
    });
  }

  protected put(marker: MarkerText): void {
    this.target()?.markers.add?.(marker, this.shared.value);
    this.close();
  }

  protected write(event: Event): void {
    event.preventDefault();
    const text = this.text.value.trim();
    if (!text) return;
    this.put({ text });
    this.text.reset();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}
