import { Injectable, inject } from '@angular/core';
import { Sound } from './sound';

/**
 * The sound effects of the game. Each is a file in public/sounds that can simply be
 * replaced by another one of the same name; any format the browsers play works if
 * the name here is changed with it.
 */
export const EFFECTS = {
  /** Somebody asks you into a private talk. */
  talkInvite: 'sounds/talk-invite.wav',
  /** You go into a private talk. */
  talkEnter: 'sounds/talk-enter.wav',
  /** You leave a private talk. */
  talkLeave: 'sounds/talk-leave.wav',
  /** 3, 2 and 1 before the hands of a vote are counted. */
  countdown: 'sounds/countdown.wav',
  /** The countdown is over and the counting begins. */
  countdownGo: 'sounds/countdown-go.wav',
  /** The hand of the clock moves on to the next seat. */
  clockTick: 'sounds/clock-tick.wav',
  /** A nomination begins. */
  nomination: 'sounds/nomination.wav',
  /** Somebody is banished. */
  execution: 'sounds/execution.wav',
  /** Night falls. */
  dusk: 'sounds/dusk.wav',
  /** Day breaks. */
  dawn: 'sounds/dawn.wav',
} as const;

export type Effect = keyof typeof EFFECTS;

/** How loud the effects are, so that they never drown the voices. */
const VOLUME = 0.5;

/**
 * Plays the sound effects, while the sound of the page is on, see Sound. Each file
 * is loaded once, the first time it is needed or as soon as sound can play.
 */
@Injectable({ providedIn: 'root' })
export class Effects {
  private readonly sound = inject(Sound);
  private context?: AudioContext;
  private readonly buffers = new Map<Effect, Promise<AudioBuffer | undefined>>();

  constructor() {
    // Browsers let a page make sound only after a click. Ready by then, the effects
    // work later, when nobody clicks.
    const ready = () => {
      if (this.ready())
        for (const effect of Object.keys(EFFECTS) as Effect[]) void this.load(effect);
    };
    document.addEventListener('pointerdown', ready, { once: true });
    document.addEventListener('keydown', ready, { once: true });
  }

  play(effect: Effect): void {
    if (!this.sound.on()) return;
    const context = this.ready();
    if (!context || context.state !== 'running') return;
    void this.load(effect).then((buffer) => {
      if (!buffer || !this.sound.on()) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = VOLUME;
      source.connect(gain).connect(context.destination);
      source.start();
    });
  }

  private load(effect: Effect): Promise<AudioBuffer | undefined> {
    let buffer = this.buffers.get(effect);
    if (!buffer) {
      const context = this.ready();
      if (!context) return Promise.resolve(undefined);
      buffer = fetch(EFFECTS[effect])
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
        .then((data) => context.decodeAudioData(data))
        .catch(() => undefined);
      this.buffers.set(effect, buffer);
    }
    return buffer;
  }

  private ready(): AudioContext | undefined {
    try {
      this.context ??= new AudioContext();
    } catch {
      return undefined;
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
    return this.context;
  }
}
