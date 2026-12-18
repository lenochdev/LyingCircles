import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A picture for behind a page. */
export interface Picture {
  src: string;
  /** The point that belongs in the middle, as fractions of width and height. */
  focus?: readonly [number, number];
}

/** All pictures are 16:9. */
const RATIO = 16 / 9;

/**
 * A picture behind the page, under a layer of the page color. Its focus is in the middle
 * of the screen, or of the parent, which must then be positioned and keep it from
 * overflowing. It is as large as it must be to cover the screen from the middle, also when
 * --shift moves it aside.
 */
@Component({
  selector: 'app-backdrop',
  imports: [NgOptimizedImage],
  host: {
    class: 'pointer-events-none inset-0 -z-10 transition-[filter] duration-700',
    'aria-hidden': 'true',
    '[class.fixed]': "place() === 'screen'",
    '[class.overflow-clip]': "place() === 'screen'",
    '[class.absolute]': "place() === 'parent'",
    '[style.translate]': "place() === 'parent' ? 'var(--shift, 0px)' : null",
    '[class.grayscale]': 'gray()',
  },
  template: `
    <div
      class="absolute top-1/2 left-1/2"
      [style.width]="width()"
      [style.aspect-ratio]="ratio"
      [style.translate]="offset()"
    >
      <img [ngSrc]="src()" fill priority alt="" class="object-cover" />
      <div
        class="bg-night absolute inset-0 transition-opacity duration-700"
        [style.opacity]="dim()"
      ></div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Backdrop {
  readonly src = input.required<string>();
  readonly focus = input<readonly [number, number] | undefined>();
  /** How much the page color covers the picture, from 0 to 1. Text right on it needs enough. */
  readonly dim = input(0);
  /** Without colors, as if veiled. */
  readonly gray = input(false);
  readonly place = input<'screen' | 'parent'>('screen');

  protected readonly ratio = RATIO;
  private readonly point = computed(() => this.focus() ?? [0.5, 0.5]);
  protected readonly offset = computed(() => {
    const [x, y] = this.point();
    return `${-100 * x}% ${-100 * y}%`;
  });
  protected readonly width = computed(() => {
    const [x, y] = this.point();
    const shift = 'max(var(--shift, 0px), -1 * var(--shift, 0px))';
    return (
      `max((50vw + ${shift}) / ${Math.min(x, 1 - x)}, ` +
      `50lvh / ${Math.min(y, 1 - y)} * ${RATIO})`
    );
  });
}
