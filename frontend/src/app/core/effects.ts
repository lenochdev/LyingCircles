import { Injectable, inject } from '@angular/core';
import { Sound } from './sound';

/**
 * The sound effects of the game. Each is a file in public/sounds. None come along,
 * as recordings need a license that lets everybody pass them on: add one with the
 * name given here. Any format the browsers play works if the name is changed with
 * it. Ogg Vorbis plays in Safari from version 18.4 on; where a file is missing or
 * does not play, its effect stays silent.
 */
export const EFFECTS = {
  /** Somebody asks you into a private talk. */
  talkInvite: 'sounds/talk-invite.ogg',
  /** You go into a private talk. */
  talkEnter: 'sounds/talk-enter.ogg',
  /** You leave a private talk. */
  talkLeave: 'sounds/talk-leave.ogg',
  /** 3, 2 and 1 before the hands of a vote are counted. */
  countdown: 'sounds/countdown.ogg',
  /** The countdown is over and the counting begins. */
  countdownGo: 'sounds/countdown-go.ogg',
  /** The hand of the clock moves on to the next seat: tick, and tock at the next. */
  clockTickA: 'sounds/clock-tick-a.ogg',
  clockTickB: 'sounds/clock-tick-b.ogg',
  /** A nomination begins. */
  nomination: 'sounds/nomination.ogg',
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

/**
 * How loud every effect is, at its loudest moment, see loudness(): about -23 dB,
 * so that all are as loud as each other and none drowns the voices.
 */
const LOUDNESS = 0.07;
/** No effect goes beyond this at its peak, so that none is distorted. */
const PEAK = 0.9;
/** How long a moment is whose loudness counts, in seconds: about what the ear takes. */
const MOMENT = 0.4;

/** How fast an effect fades out when it begins again before it is over. */
const CUT = 0.015;

/** A loaded effect, and how much louder or quieter it is played to be as loud as the others. */
interface Loaded {
  buffer: AudioBuffer;
  gain: number;
}

/**
 * Plays the sound effects, while the sound of the page is on, see Sound. Each file
 * is loaded once, the first time it is needed or as soon as sound can play, and
 * measured, so that all effects are as loud as each other whatever their files
 * are like. An effect that begins again cuts itself short, so that a fast clock
 * does not pile up its ticks.
 */
@Injectable({ providedIn: 'root' })
export class Effects {
  private readonly sound = inject(Sound);
  private context?: AudioContext;
  private readonly buffers = new Map<Effect, Promise<Loaded | undefined>>();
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
    void this.load(effect).then((loaded) => {
      if (!loaded || !this.sound.on()) return;
      const source = context.createBufferSource();
      source.buffer = loaded.buffer;
      const gain = context.createGain();
      gain.gain.value = loaded.gain;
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

  private load(effect: Effect): Promise<Loaded | undefined> {
    let loaded = this.buffers.get(effect);
    if (!loaded) {
      const context = this.ready();
      if (!context) return Promise.resolve(undefined);
      loaded = fetch(EFFECTS[effect])
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
        .then((data) => context.decodeAudioData(data))
        .then(async (buffer) => ({ buffer, gain: gainFor(buffer, await loudness(buffer)) }))
        .catch(() => undefined);
      this.buffers.set(effect, loaded);
    }
    return loaded;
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

/** How much louder or quieter a file is played to be as loud as LOUDNESS, short of PEAK. */
function gainFor(buffer: AudioBuffer, level: number): number {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    for (const sample of buffer.getChannelData(c)) peak = Math.max(peak, Math.abs(sample));
  }
  if (level <= 0 || peak <= 0) return 0;
  return Math.min(LOUDNESS / level, PEAK / peak);
}

/**
 * How loud a file is at its loudest moment, as the ear hears it: deep tones count
 * less, high ones a little more, roughly as in the measure of loudness for
 * broadcasting (EBU R 128). A file shorter than a moment counts as part of one,
 * as a short sound seems quieter. Where the browser cannot weigh the tones, they
 * count as they are.
 */
async function loudness(buffer: AudioBuffer): Promise<number> {
  let samples: Float32Array;
  try {
    const offline = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    const deep = offline.createBiquadFilter();
    deep.type = 'highpass';
    deep.frequency.value = 60;
    deep.Q.value = 0.5;
    const high = offline.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 1500;
    high.gain.value = 4;
    source.connect(deep).connect(high).connect(offline.destination);
    source.start();
    samples = (await offline.startRendering()).getChannelData(0);
  } catch {
    samples = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      buffer
        .getChannelData(c)
        .forEach((sample, i) => (samples[i] += sample / buffer.numberOfChannels));
    }
  }
  const moment = Math.max(1, Math.round(buffer.sampleRate * MOMENT));
  let sum = 0;
  let loudest = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
    if (i >= moment) sum -= samples[i - moment] * samples[i - moment];
    loudest = Math.max(loudest, sum);
  }
  return Math.sqrt(loudest / moment);
}
