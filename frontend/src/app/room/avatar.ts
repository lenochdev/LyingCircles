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

/** A person as a lamp: glowing, extinguished, speaking, or as live video. */
@Component({
  selector: 'app-avatar',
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
    } @else {
      <span aria-hidden="true">{{ initials() }}</span>
    }
  `,
  host: {
    class:
      'flex aspect-square items-center justify-center overflow-hidden rounded-full border-2 font-semibold transition-shadow duration-500',
    '[class]': 'look()',
    '[class.opacity-50]': '!person().online',
    '[class.ring-4]': 'speaking()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Avatar {
  private readonly store = inject(RoomStore);
  private readonly voice = inject(Voice);
  private readonly screen = viewChild<ElementRef<HTMLVideoElement>>('screen');

  readonly person = input.required<Person>();
  readonly lit = input(true);

  protected readonly video = computed(() => this.voice.videos().get(this.person().id));
  protected readonly speaking = computed(() => this.voice.speaking().has(this.person().id));
  protected readonly isMe = computed(() => this.person().id === this.store.state()?.you.id);
  protected readonly look = computed(() =>
    this.lit()
      ? 'border-lamp bg-lamp text-night ring-ink shadow-[0_0_1.75rem_-0.25rem_var(--color-lamp)]'
      : 'border-line border-dashed bg-night text-muted ring-ink',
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
