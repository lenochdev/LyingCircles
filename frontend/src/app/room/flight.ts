import { Directive, ElementRef, OnInit, inject, input, output } from '@angular/core';
import { Whisper } from '../core/protocol';

/** A message on its way from one picture to the next, see Circle and Whisper. */
export interface Flight {
  key: string;
  /** The width of the letter, in pixels. */
  size: number;
  ms: number;
  frames: Keyframe[];
}

interface Point {
  x: number;
  y: number;
}

/** A picture: where its middle is and how far its edge is from there. */
export interface Picture extends Point {
  r: number;
}

/** The key of a whisper, which tells it apart from the others. */
export function whisperKey(whisper: Whisper): string {
  return `${whisper.from} ${whisper.to} ${whisper.at}`;
}

/**
 * How a whisper flies, as a letter from one picture to the other on a curve that bends
 * away from the middle of the circle. A short one is small and quick, a long one large
 * and slow. Without motion it shows between the two and fades.
 */
export function flight(
  whisper: Whisper,
  from: Picture,
  to: Picture,
  middle: Point,
  still: boolean,
): Flight {
  // 0 for a word, 1 for some 400 characters and more.
  const much = Math.min(1, Math.log(Math.max(1, whisper.length)) / Math.log(400));
  const r = Math.min(from.r, to.r);
  const size = Math.round(r * (0.35 + 0.6 * much));
  const ms = Math.round(700 + 2600 * much);
  const half = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const chord = Math.hypot(to.x - from.x, to.y - from.y);
  let out = { x: half.x - middle.x, y: half.y - middle.y };
  const away = Math.hypot(out.x, out.y) || 1;
  out = { x: out.x / away, y: out.y / away };
  const control = { x: half.x + out.x * 0.35 * chord, y: half.y + out.y * 0.35 * chord };
  const at = (t: number, p: Point) => ({
    x: (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * control.x + t * t * p.x,
    y: (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * control.y + t * t * p.y,
  });
  const place = ({ x, y }: Point, scale: number) =>
    `translate(${Math.round(x - size / 2)}px, ${Math.round(y - size / 2)}px) scale(${scale})`;
  if (still) {
    const there = at(0.5, to);
    return {
      key: whisperKey(whisper),
      size,
      ms: 1200,
      frames: [
        { transform: place(there, 1), opacity: 0 },
        { transform: place(there, 1), opacity: 1, offset: 0.3 },
        { transform: place(there, 1), opacity: 0 },
      ],
    };
  }
  const steps = 16;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const opacity = t < 0.12 ? t / 0.12 : t > 0.85 ? (1 - t) / 0.15 : 1;
    frames.push({ transform: place(at(t, to), 0.7 + 0.3 * Math.sin(Math.PI * t)), opacity });
  }
  return { key: whisperKey(whisper), size, ms, frames };
}

/** Lets an element fly as a flight says and tells when it has landed. */
@Directive({ selector: '[appFlight]' })
export class Fly implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly appFlight = input.required<Flight>();
  readonly landed = output<void>();

  ngOnInit(): void {
    const flight = this.appFlight();
    const animation = this.element.nativeElement.animate(flight.frames, {
      duration: flight.ms,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    animation.finished.then(
      () => this.landed.emit(),
      () => this.landed.emit(),
    );
  }
}
