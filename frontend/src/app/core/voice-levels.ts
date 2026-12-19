/** Loudness, as the root mean square of the samples, from which somebody speaks: -40 dBFS. */
const LOUD = 0.01;
/** How long somebody still speaks after the last loud moment, so that pauses between words do not count. */
const HOLD_MS = 300;
/** How often the sound is measured. */
const INTERVAL_MS = 50;

interface Meter {
  identity: string;
  track: MediaStreamTrack;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
  loudAt: number;
}

/**
 * Tells who speaks from the sound itself: from what arrives of everybody else,
 * and from what leaves your own microphone. The media server says so too, but
 * only after it has smoothed the levels, which takes about a second.
 */
export class Levels {
  private readonly context?: AudioContext;
  private readonly meters = new Map<string, Meter>();
  private timer?: ReturnType<typeof setInterval>;
  /** Who was last reported, sorted and joined; undefined if nobody was yet. */
  private reported?: string;
  private readonly wake = () => void this.context?.resume().catch(() => undefined);
  private readonly onStateChange = () => {
    if (this.context?.state === 'suspended') this.listenForWake();
  };

  constructor(private readonly changed: (speaking: ReadonlySet<string>) => void) {
    try {
      this.context = new AudioContext();
    } catch {
      return;
    }
    this.context.addEventListener('statechange', this.onStateChange);
    // Voice is turned on by a click or after one, so browsers usually let the
    // sound run at once. Some want a click of its own.
    this.wake();
    this.listenForWake();
  }

  /** Whether the sound can be measured. If not, the media server has to tell. */
  get working(): boolean {
    return this.context?.state === 'running';
  }

  /** Measures a track, under a key that names it, such as its sid. */
  add(key: string, identity: string, track: MediaStreamTrack): void {
    if (!this.context || this.meters.get(key)?.track === track) return;
    this.remove(key);
    try {
      const source = this.context.createMediaStreamSource(new MediaStream([track]));
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      this.meters.set(key, { identity, track, source, analyser, samples, loudAt: -Infinity });
    } catch {
      return;
    }
    this.timer ??= setInterval(() => this.measure(), INTERVAL_MS);
  }

  remove(key: string): void {
    const meter = this.meters.get(key);
    if (!meter) return;
    meter.source.disconnect();
    this.meters.delete(key);
    this.measure();
    if (!this.meters.size) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  close(): void {
    clearInterval(this.timer);
    this.unlistenForWake();
    this.context?.removeEventListener('statechange', this.onStateChange);
    for (const meter of this.meters.values()) meter.source.disconnect();
    this.meters.clear();
    void this.context?.close().catch(() => undefined);
  }

  private listenForWake(): void {
    document.addEventListener('pointerdown', this.wake);
    document.addEventListener('keydown', this.wake);
  }

  private unlistenForWake(): void {
    document.removeEventListener('pointerdown', this.wake);
    document.removeEventListener('keydown', this.wake);
  }

  private measure(): void {
    if (!this.working) {
      // Once it works, report at once, whatever the media server said before.
      this.reported = undefined;
      return;
    }
    this.unlistenForWake();
    const now = performance.now();
    const speaking = new Set<string>();
    for (const meter of this.meters.values()) {
      meter.analyser.getFloatTimeDomainData(meter.samples);
      let sum = 0;
      for (const sample of meter.samples) sum += sample * sample;
      if (Math.sqrt(sum / meter.samples.length) > LOUD) meter.loudAt = now;
      if (now - meter.loudAt < HOLD_MS) speaking.add(meter.identity);
    }
    const reported = [...speaking].sort().join(' ');
    if (reported === this.reported) return;
    this.reported = reported;
    this.changed(speaking);
  }
}
