import { Injectable, inject } from '@angular/core';
import { Sound } from './sound';

/**
 * The sound effects of the game. Each is a file in public/sounds that can simply be
 * replaced by another one of the same name; any format the browsers play works if
 * the name here is changed with it. Ogg Vorbis plays in Safari from version 18.4 on;
 * where a file does not play, its effect stays silent.
 */
export const EFFECTS = {
  /** Somebody asks you into a private talk. */
  talkInvite: 'sounds/talk-invite.ogg',
  /** You go into a private talk. */
  talkEnter: 'sounds/talk-enter.ogg',
  /** You leave a private talk. */
  talkLeave: 'sounds/talk-leave.ogg',
  /** 3, 2 and 1 before the hands of a vote are counted. */
  countdown: 'sounds/countdown.wav',
  /** The countdown is over and the counting begins. */
  countdownGo: 'sounds/countdown-go.wav',
  /** The hand of the clock moves on to the next seat: tick, and tock at the next. */
  clockTickA: 'sounds/clock-tick-a.ogg',
  clockTickB: 'sounds/clock-tick-b.ogg',
  /** A nomination begins. */
  nomination: 'sounds/nomination.wav',
  /** Somebody is banished. */
  execution: 'sounds/execution.ogg',
  /** Night falls. */
  dusk: 'sounds/dusk.ogg',
  /** Day breaks. */
  dawn: 'sounds/dawn.ogg',
  /** Everybody is called back to the main place. */
  gong: 'sounds/gong.ogg',
} as const;

export type Effect = keyof typeof EFFECTS;

/** How loud the effects are, so that they never drown the voices. */
const VOLUME = 0.5;

/**
 * How many times louder than the others an effect is played whose recording is
 * quieter: the gong is meant to be heard.
 */
const LOUDER: Partial<Record<Effect, number>> = { gong: 2 };

/** How fast an effect fades out when it begins again before it is over. */
const CUT = 0.015;

/**
 * Plays the sound effects, while the sound of the page is on, see Sound. Each file
 * is loaded once, the first time it is needed or as soon as sound can play. An
 * effect that begins again cuts itself short, so that a fast clock does not pile
 * up its ticks.
 */
@Injectable({ providedIn: 'root' })
export class Effects {
  private readonly sound = inject(Sound);
  private context?: AudioContext;
  private readonly buffers = new Map<Effect, Promise<AudioBuffer | undefined>>();
  private readonly playing = new Map<Effect, { source: AudioBufferSourceNode; gain: GainNode }>();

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
      gain.gain.value = VOLUME * (LOUDER[effect] ?? 1);
      source.connect(gain).connect(context.destination);
      const before = this.playing.get(effect);
      if (before) {
        before.gain.gain.setTargetAtTime(0, context.currentTime, CUT);
        before.source.stop(context.currentTime + CUT * 6);
      }
      const now = { source, gain };
      this.playing.set(effect, now);
      source.onended = () => {
        if (this.playing.get(effect) === now) this.playing.delete(effect);
      };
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
