import { NgOptimizedImage } from '@angular/common';
import { LucideArmchair } from '@lucide/angular';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Voice } from '../core/voice';
import { characterPicture } from './characters';

/**
 * A person, as live video or, without video and for everybody at night outside
 * a private talk, as their character. Only your own glows like a lamp, so that you find yourself
 * at once. Whoever is not lit, such as somebody who is out, is drawn with a
 * dashed border and in grey, as an empty seat is with a chair. While somebody speaks, a ring pulses around them
 * (see .speaking in styles.css).
 */
@Component({
  selector: 'app-avatar',
  imports: [LucideArmchair, NgOptimizedImage],
  template: `
    @if (video()) {
      <video
        #screen
        autoplay
        playsinline
        muted
        class="size-full object-cover transition-[filter] duration-500"
        [class.-scale-x-100]="isMe()"
        [class.grayscale]="!lit()"
      ></video>
    } @else if (picture(); as picture) {
      <img
        [ngSrc]="picture"
        [priority]="priority()"
        fill
        alt=""
        class="object-cover transition-[filter] duration-500"
        [class.grayscale]="!lit()"
      />
    } @else if (person().empty) {
      <svg lucideArmchair class="size-1/3" aria-hidden="true"></svg>
    } @else {
      <span aria-hidden="true">{{ initials() }}</span>
    }
  `,
  host: {
    class:
      'relative flex aspect-square items-center justify-center overflow-hidden rounded-full border-2 font-semibold transition-[box-shadow,filter,opacity,scale] duration-700',
    '[class]': 'look()',
    '[class.opacity-50]': '!person().online',
    // Whoever is not where you are fades into the mist, see styles.css.
    '[class.fog]': 'person().away',
    '[class.mist]': 'person().away',
    '[class.speaking]': 'speaking()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Avatar {
  private readonly store = inject(RoomStore);
  private readonly voice = inject(Voice);
  private readonly screen = viewChild<ElementRef<HTMLVideoElement>>('screen');

  readonly person = input.required<Person>();
  readonly lit = input(true);
  /** Whether the picture is among the largest of the page, to be loaded first. */
  readonly priority = input(false);

  protected readonly video = computed(() =>
    this.store.pictures() ? this.voice.videos().get(this.person().id) : undefined,
  );
  protected readonly picture = computed(() => {
    const character = this.person().character;
    return character ? characterPicture(character) : undefined;
  });
  protected readonly speaking = computed(() => this.voice.speaking().has(this.person().id));
  protected readonly isMe = computed(() => this.person().id === this.store.state()?.you.id);
  protected readonly look = computed(() => {
    const glow = 'border-lamp shadow-[0_0_1.75rem_-0.25rem_var(--color-lamp)]';
    if (this.isMe()) {
      return this.lit()
        ? `${glow} bg-lamp text-night`
        : `${glow} border-dashed bg-night text-muted`;
    }
    return this.lit() && !this.person().empty
      ? 'border-muted bg-raised text-ink'
      : 'border-line border-dashed bg-night text-muted';
  });
  protected readonly initials = computed(() =>
    this.person()
      .name.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => [...word][0].toUpperCase())
      .join(''),
  );

  constructor() {
    effect((onCleanup) => {
      const track = this.video();
      const element = this.screen()?.nativeElement;
      if (!track || !element) return;
      track.attach(element);
      onCleanup(() => track.detach(element));
    });
  }
}
