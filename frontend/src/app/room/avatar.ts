import { NgOptimizedImage } from '@angular/common';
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
 * A person as a lamp: glowing, extinguished, or as live video. Without video,
 * and for everybody at night, it shows their character. While they speak, a
 * ring pulses around it (see .speaking in styles.css).
 */
@Component({
  selector: 'app-avatar',
  imports: [NgOptimizedImage],
  template: `
    @if (video()) {
      <video
        #screen
        autoplay
        playsinline
        muted
        class="size-full object-cover"
        [class.-scale-x-100]="isMe()"
      ></video>
    } @else if (picture(); as picture) {
      <img
        [ngSrc]="picture"
        fill
        alt=""
        class="object-cover transition-[filter] duration-500"
        [class.grayscale]="!lit()"
      />
    } @else {
      <span aria-hidden="true">{{ initials() }}</span>
    }
  `,
  host: {
    class:
      'relative flex aspect-square items-center justify-center overflow-hidden rounded-full border-2 font-semibold transition-shadow duration-500',
    '[class]': 'look()',
    '[class.opacity-50]': '!person().online',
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

  protected readonly video = computed(() =>
    this.store.night() ? undefined : this.voice.videos().get(this.person().id),
  );
  protected readonly picture = computed(() => {
    const character = this.person().character;
    return character ? characterPicture(character) : undefined;
  });
  protected readonly speaking = computed(() => this.voice.speaking().has(this.person().id));
  protected readonly isMe = computed(() => this.person().id === this.store.state()?.you.id);
  protected readonly look = computed(() =>
    this.lit()
      ? 'border-lamp bg-lamp text-night shadow-[0_0_1.75rem_-0.25rem_var(--color-lamp)]'
      : 'border-line border-dashed bg-night text-muted',
  );
  protected readonly initials = computed(() =>
    this.person()
      .name.split(' ')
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
