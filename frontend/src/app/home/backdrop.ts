import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A picture behind the whole page, under a layer of the page color. */
@Component({
  selector: 'app-backdrop',
  imports: [NgOptimizedImage],
  host: { class: 'pointer-events-none fixed inset-0 -z-10', 'aria-hidden': 'true' },
  template: `
    <img [ngSrc]="src()" fill priority alt="" class="object-cover" />
    <div class="bg-night absolute inset-0" [style.opacity]="dim()"></div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Backdrop {
  readonly src = input.required<string>();
  /** How much the page color covers the picture, from 0 to 1. Text right on it needs enough. */
  readonly dim = input(0);
}
