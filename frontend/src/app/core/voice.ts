import { Injectable, OnDestroy, effect, inject, signal, untracked } from '@angular/core';
import type {
  LocalParticipant,
  LocalTrack,
  Participant,
  RemoteTrack,
  Room,
  TrackPublication,
  VideoTrack,
} from 'livekit-client';
import { TextError } from './core-text';
import { Text } from './i18n';
import { RoomRef, request, roomUrl } from './sessions';
import { Sound } from './sound';
import { readStorage, writeStorage } from './storage';
import { Levels } from './voice-levels';

type Device = 'mic' | 'camera';

export type VoiceStatus = 'off' | 'connecting' | 'on';

const RETRY_MS = 1500;
/** After this many failed attempts in a row, the person learns that we keep trying. */
const MAX_ATTEMPTS = 4;
/** Set once somebody has joined the voice chat, which nobody leaves again. */
const JOINED_KEY = 'lying-circles:voice-joined';

/** How long to wait before the attempt after the given one: longer each time, at most 10 s. */
function retryDelay(attempt: number): number {
  return Math.min(10_000, RETRY_MS * 2 ** Math.max(0, attempt - 1));
}

/** Where somebody is heard, as who, and whether others hear them there. */
export interface Place {
  space: string;
  id: string;
  speaks: boolean;
  /**
   * A space whose room stays connected while you are elsewhere, so that
   * nobody there notices that you have left: you send silence to it and hear
   * nothing from it.
   */
  linger?: string;
  /** Whether you send pictures where you are, if your camera is on. */
  pictures: boolean;
}

function placeKey({ space, id, speaks }: Pick<Place, 'space' | 'id' | 'speaks'>): string {
  return `${space} ${id} ${speaks}`;
}

/** What the server lets you join. */
interface Grant {
  space: string;
  speaks: boolean;
  token: string;
  /** The room to linger in, see Place.linger. */
  linger?: { space: string; token: string };
}

/** A connection to the LiveKit room of one space. */
interface Line {
  room: Room;
  space: string;
  speaks: boolean;
  /** The place it was joined as, see placeKey. */
  key: string;
  /** Holds the audio elements and is dropped with the line. */
  speakers: HTMLElement;
  /** Measures the sound and is dropped with the line. */
  levels: Levels;
  /** Whether you only linger in the room, see Place.linger. */
  silent: boolean;
  /** Whether your microphone was on here when you began to linger. */
  micOn: boolean;
}

/**
 * Keeps the voice connection in the space the person is in. Each space is a
 * separate LiveKit room, so changing spaces means leaving one and joining
 * another; only the room you linger in (see Place.linger) stays connected,
 * silent and unheard, until you come back or need it no longer. Camera and
 * microphone go along from room to room (see spare) rather than being opened
 * anew, which phones and headsets take badly. Once
 * somebody has joined, there is no way out: the connection is what the
 * game lives on, so it is tried again and again, and after the page is
 * loaded anew the first click or key brings it back.
 */
@Injectable()
export class Voice implements OnDestroy {
  readonly status = signal<VoiceStatus>('off');
  readonly problem = signal<Text | null>(null);
  readonly micOn = signal(true);
  readonly cameraOn = signal(false);
  /** Who sound comes from right now, by identity, yourself included. */
  readonly speaking = signal<ReadonlySet<string>>(new Set());
  readonly videos = signal<ReadonlyMap<string, VideoTrack>>(new Map());
  /** Who is in the voice room where you are, by identity, and whether their microphone is on. */
  readonly mics = signal<ReadonlyMap<string, boolean>>(new Map());
  /** Whether you only hear and see the others, as the gallery does. */
  readonly listening = signal(false);
  /** Whether the person has joined the voice chat before, here or in another room. */
  readonly joinedBefore = signal(readStorage(JOINED_KEY) !== null);
  /**
   * Whether the browser holds the sound of the others back until a click,
   * as Safari and Firefox may when voice connects without one.
   */
  readonly blocked = signal(false);

  private readonly sound = inject(Sound);

  private ref?: RoomRef;
  private token = '';
  private enabled = false;
  private destroyed = false;
  private place?: Place;
  /** The room of the space you are in. */
  private line?: Line;
  /** The room you linger in, see Place.linger. */
  private lingering?: Line;
  /** The line for which the room to linger in was last joined anew. */
  private lingerTried?: Line;
  private busy = false;
  /** Set when sync is asked for while it runs, so that it runs once more. */
  private again = false;
  private disconnects = 0;
  private connectedAt = 0;
  private readonly applying: Record<Device, boolean> = { mic: false, camera: false };
  /**
   * The tracks of the room you have just left, for the next one to publish
   * instead of opening the devices anew. Whatever it does not take is stopped.
   */
  private readonly spare: Partial<Record<Device, LocalTrack>> = {};
  private retry?: ReturnType<typeof setTimeout>;
  /** Takes the listeners for the first click or key away again, see enableIfAllowed. */
  private stopWaiting?: () => void;
  private readonly online = () => {
    if (this.enabled && !this.line) void this.sync();
  };

  constructor() {
    window.addEventListener('online', this.online);
    effect(() => {
      const hear = this.sound.on();
      untracked(() => {
        if (this.line) quiet(this.line, hear);
      });
    });
  }

  configure(ref: RoomRef, token: string): void {
    this.ref = ref;
    this.token = token;
  }

  /** Must be called from a click, otherwise browsers block the audio. */
  enable(): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    this.enabled = true;
    this.disconnects = 0;
    this.problem.set(null);
    this.stopWaiting?.();
    this.joinedBefore.set(true);
    writeStorage(JOINED_KEY, '1');
    return this.sync();
  }

  private disable(): Promise<void> {
    this.enabled = false;
    this.disconnects = 0;
    clearTimeout(this.retry);
    this.dropSpare('mic');
    this.dropSpare('camera');
    return this.sync();
  }

  /**
   * Turns voice on if the browser lets it play sound and, for speaking, use
   * the microphone without asking. Otherwise the person has to click; who
   * has joined before is brought back by the first click or key anywhere.
   */
  async enableIfAllowed(speaks: boolean): Promise<boolean> {
    if (this.destroyed || this.enabled) return false;
    if (!navigator.userActivation?.hasBeenActive) {
      if (this.joinedBefore()) this.enableOnFirstGesture();
      return false;
    }
    if (speaks) {
      const state = await navigator.permissions
        ?.query({ name: 'microphone' as PermissionName })
        .then((status) => status.state)
        .catch(() => 'prompt');
      if (state !== 'granted' && !this.joinedBefore()) return false;
      if (this.destroyed || this.enabled) return false;
    }
    await this.enable();
    return true;
  }

  /** Browsers play sound only after a click or a key, so voice waits for the first one. */
  private enableOnFirstGesture(): void {
    if (this.stopWaiting) return;
    const events = ['pointerdown', 'keydown'] as const;
    const go = () => void this.enable();
    for (const event of events) document.addEventListener(event, go, { capture: true });
    this.stopWaiting = () => {
      for (const event of events) document.removeEventListener(event, go, { capture: true });
      this.stopWaiting = undefined;
    };
  }

  follow(place: Place | undefined): void {
    const prev = this.place ? placeKey(this.place) : undefined;
    const next = place ? placeKey(place) : undefined;
    if (prev !== next) this.disconnects = 0;
    const pictures = this.place?.pictures !== place?.pictures;
    this.place = place;
    void this.sync();
    if (pictures) void this.applyCamera();
  }

  /**
   * Turns the sound of the page on and off; where the browser holds it back,
   * turns it on. Must be called from a click or a key, see blocked.
   */
  async toggleSound(): Promise<void> {
    const line = this.line;
    if (!this.blocked() && this.sound.on()) {
      this.sound.set(false);
      return;
    }
    this.sound.set(true);
    if (!line) return;
    await line.room.startAudio().catch(() => undefined);
    // LiveKit plays every element it starts, whatever was meant for it meanwhile.
    if (this.line !== line) return;
    quiet(line, this.sound.on());
    this.blocked.set(!line.room.canPlaybackAudio);
  }

  async toggleMic(): Promise<void> {
    this.micOn.update((on) => !on);
    await this.applyMic();
  }

  async toggleCamera(): Promise<void> {
    this.cameraOn.update((on) => !on);
    await this.applyCamera();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.retry);
    this.stopWaiting?.();
    window.removeEventListener('online', this.online);
    void this.disable();
  }

  private goal(): string | undefined {
    return !this.destroyed && this.enabled && this.place ? placeKey(this.place) : undefined;
  }

  private async sync(): Promise<void> {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    clearTimeout(this.retry);
    let attempts = 0;
    try {
      do {
        this.again = false;
        while (this.goal() !== this.line?.key) {
          const goal = this.goal();
          await this.leave(goal);
          if (goal === undefined) continue;
          // Back where you lingered: that room is still connected.
          if (this.lingering?.key === goal) {
            this.comeBack();
            continue;
          }
          try {
            await this.join(goal);
          } catch (error) {
            // The server throws people out of a space they were sent away from,
            // even while they are still connecting to it.
            if (this.goal() !== goal) continue;
            if (isPermanentVoiceError(error)) throw error;
            // Nobody gives up on the voice chat; it is tried until it works.
            if (++attempts >= MAX_ATTEMPTS) this.problem.set({ key: 'core.voice.retrying' });
            this.status.set('connecting');
            await new Promise((resolve) => setTimeout(resolve, retryDelay(attempts)));
            continue;
          }
          if (this.problem()?.key === 'core.voice.retrying') this.problem.set(null);
          // The server was ahead of us; the matching state is on its way.
          if (this.goal() === goal && this.line?.key !== goal) break;
        }
        await this.keepLingering();
      } while (this.again);
    } catch (error) {
      this.enabled = false;
      await this.leave(undefined);
      await this.stopLingering();
      this.dropSpare('mic');
      this.dropSpare('camera');
      this.problem.set(error instanceof TextError ? error.text : { key: 'core.voice.failed' });
    } finally {
      this.busy = false;
      this.status.set(this.line ? 'on' : this.enabled ? 'connecting' : 'off');
    }
  }

  private async join(goal: string): Promise<void> {
    const ref = this.ref;
    if (!ref || !this.place) return;
    this.status.set('connecting');
    const grant = await request<Grant>(`${roomUrl(ref)}/voice`, {}, this.token);
    if (this.goal() !== goal) return;
    await this.connect(grant.space, grant.token, grant.speaks, false, () => this.goal() === goal);
  }

  /**
   * Leaves the room you are in. If you are going to another space while you
   * must not be seen leaving this one, you linger in it instead.
   */
  private async leave(next: string | undefined): Promise<void> {
    const line = this.line;
    if (!line) return;
    this.line = undefined;
    this.clearSignals();
    if (next !== undefined && this.place?.linger === line.space) {
      await this.stopLingering();
      line.micOn = this.micOn();
      line.silent = true;
      quiet(line, this.sound.on());
      this.lingering = line;
      // Your picture goes with you; the microphone stays, sending silence.
      this.keepSpare(line, 'camera');
      return;
    }
    if (next !== undefined) {
      this.keepSpare(line, 'mic');
      this.keepSpare(line, 'camera');
    }
    await close(line);
  }

  /**
   * Takes a track of yours out of a room without stopping it, see spare. A
   * camera that is off has already let go of its device and is not kept.
   */
  private keepSpare(line: Line, device: Device): void {
    const local = line.room.localParticipant;
    // Microphones are the only sound anybody sends here, and cameras the only pictures.
    const publications =
      device === 'mic' ? local.audioTrackPublications : local.videoTrackPublications;
    const track = [...publications.values()][0]?.track;
    if (!track || track.mediaStreamTrack.readyState !== 'live') return;
    if (device === 'camera' && track.isMuted) return;
    // LiveKit takes the track out at once and only then tells the room, which
    // nobody has to wait for, least of all when the room is left anyway.
    void local.unpublishTrack(track, false).catch(() => undefined);
    if ([...local.trackPublications.values()].some((p) => p.track === track)) return;
    this.dropSpare(device);
    this.spare[device] = track;
  }

  private dropSpare(device: Device): void {
    this.spare[device]?.stop();
    delete this.spare[device];
  }

  /**
   * Publishes the track kept from the room you left in the room you are in, if
   * it has none of its own yet; a camera only where it is wanted. Otherwise
   * the track is stopped, and LiveKit opens the device itself if needed.
   */
  private async adopt(line: Line, device: Device, on: boolean): Promise<void> {
    const track = this.spare[device];
    if (!track) return;
    delete this.spare[device];
    const local = line.room.localParticipant;
    const usable =
      (on || device === 'mic') &&
      track.mediaStreamTrack.readyState === 'live' &&
      !local.getTrackPublication(track.source);
    if (!usable) {
      track.stop();
      return;
    }
    await local.publishTrack(track).catch(() => track.stop());
  }

  /** Takes the room you lingered in back, with your microphone as you left it. */
  private comeBack(): void {
    const line = this.lingering;
    if (!line) return;
    this.lingering = undefined;
    this.line = line;
    line.silent = false;
    quiet(line, this.sound.on());
    this.blocked.set(!line.room.canPlaybackAudio);
    this.micOn.set(line.micOn);
    this.listening.set(!line.speaks);
    this.videos.set(collectVideos(line.room));
    this.mics.set(collectMics(line.room));
    void this.applyMic();
    void this.applyCamera();
  }

  /**
   * Keeps the room you linger in for as long as you need it. After a reload or
   * a lost connection, it is joined anew, silent from the start.
   */
  private async keepLingering(): Promise<void> {
    const wanted = this.goal() !== undefined ? this.place?.linger : undefined;
    if (this.lingering && this.lingering.space !== wanted) await this.stopLingering();
    const ref = this.ref;
    const line = this.line;
    if (!ref || !wanted || !line || this.lingering || this.lingerTried === line) return;
    this.lingerTried = line;
    const stillWanted = () =>
      this.line === line && this.goal() !== undefined && this.place?.linger === wanted;
    try {
      const grant = await request<Grant>(`${roomUrl(ref)}/voice`, {}, this.token);
      if (grant.linger?.space !== wanted || !stillWanted() || this.lingering) return;
      await this.connect(grant.linger.space, grant.linger.token, grant.speaks, true, stillWanted);
    } catch {
      // Then you are only missed where you have left.
    }
  }

  private async stopLingering(): Promise<void> {
    const line = this.lingering;
    this.lingering = undefined;
    if (line) await close(line);
  }

  /**
   * Connects to the room of a space: as the room you are in or, with linger,
   * as the room you linger in.
   */
  private async connect(
    space: string,
    token: string,
    speaks: boolean,
    linger: boolean,
    stillWanted: () => boolean,
  ): Promise<void> {
    const id = this.place?.id;
    if (!id) return;
    const { DisconnectReason, Room, RoomEvent, Track, VideoPresets, createLocalAudioTrack } =
      await import('livekit-client');
    if (!stillWanted()) return;
    const room = new Room({
      // Faces are at most 200 CSS pixels high, so 320x180 is usually all that
      // gets sent, and 160x90 to phones. Counting CSS pixels keeps it so on
      // sharp screens too, which would otherwise ask for twice the size.
      adaptiveStream: { pixelDensity: 1 },
      dynacast: true,
      // The top layer is the camera itself: 640x360 instead of LiveKit's
      // 1280x720, should anybody ever want more than 180 pixels.
      videoCaptureDefaults: { resolution: VideoPresets.h360.resolution },
      publishDefaults: { videoSimulcastLayers: [VideoPresets.h90, VideoPresets.h180] },
    });
    const speakers = document.createElement('div');
    speakers.hidden = true;
    speakers.dataset['speakers'] = '';
    document.body.append(speakers);
    const levels = new Levels((speaking) => {
      if (this.line?.levels === levels) this.speaking.set(speaking);
    });
    const line: Line = {
      room,
      space,
      speaks,
      key: placeKey({ space, id, speaks }),
      speakers,
      levels,
      silent: linger,
      micOn: this.micOn(),
    };
    // LiveKit detaches elements before it reports the end of a track, so
    // track.detach() would no longer return them.
    const elements = new Map<RemoteTrack, HTMLElement>();
    let connected = false;
    const isCurrent = () => this.line === line;
    const isOurs = () => isCurrent() || this.lingering === line;
    const refresh = () => {
      if (!isCurrent()) return;
      this.videos.set(collectVideos(room));
      this.mics.set(collectMics(room));
    };
    const restarted = () => {
      if (line.silent) quiet(line, this.sound.on());
    };
    const measure = (publication: TrackPublication, participant: Participant) => {
      const track = publication.track;
      if (track?.kind === 'audio') {
        levels.add(publication.trackSid, participant.identity, track.mediaStreamTrack);
      }
    };
    room
      .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (!isOurs()) return;
        if (track.kind === 'audio') {
          const element = track.attach();
          element.muted = line.silent || !this.sound.on();
          elements.set(track, element);
          speakers.append(element);
          measure(publication, participant);
        }
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        if (!isOurs()) return;
        elements.get(track)?.remove();
        elements.delete(track);
        levels.remove(publication.trackSid);
        refresh();
      })
      .on(RoomEvent.LocalTrackPublished, (publication, participant) => {
        if (!isOurs()) return;
        // LiveKit switches a microphone it restarts back on.
        publication.track?.on('restarted', restarted);
        measure(publication, participant);
        refresh();
      })
      .on(RoomEvent.LocalTrackUnpublished, (publication) => {
        // A track that goes on to the next room takes no listener of this one along.
        publication.track?.off('restarted', restarted);
        if (!isOurs()) return;
        levels.remove(publication.trackSid);
        refresh();
      })
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackPublished, refresh)
      .on(RoomEvent.TrackUnpublished, refresh)
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackUnmuted, (publication, participant) => {
        if (!isOurs()) return;
        // A microphone that had stopped comes back as a new track.
        measure(publication, participant);
        refresh();
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (isCurrent()) this.blocked.set(!room.canPlaybackAudio);
      })
      // Only if the browser does not let us measure the sound ourselves.
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (isCurrent() && !levels.working) {
          this.speaking.set(new Set(speakers.map((p) => p.identity)));
        }
      })
      .on(RoomEvent.Disconnected, (reason) => {
        if (!connected) return; // we left on purpose or connect() is failing
        if (this.lingering === line) {
          // keepLingering joins it anew if it is still needed.
          this.lingering = undefined;
          this.lingerTried = undefined;
          void close(line);
          void this.sync();
          return;
        }
        if (!isCurrent()) return;
        this.line = undefined;
        this.clearSignals();
        void close(line);
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
          this.enabled = false;
          this.status.set('off');
          this.problem.set({ key: 'core.voice.otherTab' });
          return;
        }
        if (Date.now() - this.connectedAt >= 10_000) this.disconnects = 0;
        // Nobody gives up on the voice chat; it is tried until it works.
        if (++this.disconnects > MAX_ATTEMPTS) this.problem.set({ key: 'core.voice.retrying' });
        // Usually we were moved and the new state follows within moments.
        this.status.set('connecting');
        clearTimeout(this.retry);
        this.retry = setTimeout(() => void this.sync(), retryDelay(this.disconnects));
      });

    const forget = () => {
      if (this.line === line) {
        this.line = undefined;
        this.clearSignals();
      }
      if (this.lingering === line) this.lingering = undefined;
    };
    // LiveKit names its own TURN server, for networks that block the direct way.
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    if (linger) this.lingering = line;
    else this.line = line;
    try {
      await room.connect(`${scheme}://${location.host}`, token);
    } catch {
      forget();
      await close(line);
      throw new TextError({ key: 'core.voice.unreachable' });
    }
    if (!isOurs() || !stillWanted()) {
      forget();
      await close(line);
      return;
    }
    connected = true;
    if (linger) {
      // As if the microphone had been on here all along, only silent.
      if (!speaks || !line.micOn) return;
      const track = await createLocalAudioTrack();
      track.mediaStreamTrack.enabled = false;
      if (this.lingering !== line) {
        track.stop();
        return;
      }
      await room.localParticipant
        .publishTrack(track, { source: Track.Source.Microphone })
        .catch(() => track.stop());
      return;
    }
    this.connectedAt = Date.now();
    this.listening.set(!speaks);
    this.blocked.set(!room.canPlaybackAudio);
    refresh();
    // Devices take a moment to open. Nobody has to wait for them, least of all
    // somebody who is moved on in the meantime.
    void this.applyMic();
    void this.applyCamera();
  }

  private clearSignals(): void {
    this.listening.set(false);
    this.blocked.set(false);
    this.speaking.set(new Set());
    this.videos.set(new Map());
    this.mics.set(new Map());
  }

  private applyMic(): Promise<void> {
    return this.apply(
      'mic',
      () => this.micOn(),
      () => this.micOn.set(false),
      (local, on) => local.setMicrophoneEnabled(on),
    );
  }

  /**
   * At night pictures are only sent in a private talk, so that nobody sees
   * them anywhere else, not even in the browser's developer tools.
   */
  private applyCamera(): Promise<void> {
    return this.apply(
      'camera',
      () => this.cameraOn() && !!this.place?.pictures,
      () => this.cameraOn.set(false),
      (local, on) => local.setCameraEnabled(on),
    );
  }

  private async apply(
    device: Device,
    wanted: () => boolean,
    failed: () => void,
    enable: (local: LocalParticipant, on: boolean) => Promise<unknown>,
  ): Promise<void> {
    const line = this.line;
    // A camera kept for the next room goes off as soon as it is not wanted.
    if (this.listening() || (device === 'camera' && !wanted())) this.dropSpare(device);
    if (!line || this.listening() || this.applying[device]) return;
    this.applying[device] = true;
    try {
      let on: boolean;
      do {
        on = wanted();
        await this.adopt(line, device, on);
        await enable(line.room.localParticipant, on);
        // Whoever has gone on meanwhile only lingers here, and their picture
        // goes with them.
        if (line.silent) quiet(line, this.sound.on());
        if (line.silent && device === 'camera') this.keepSpare(line, device);
        // It may have been switched off while the device was still opening.
      } while (this.line === line && wanted() !== on);
      if (this.line === line && this.problem()?.key === 'core.voice.blocked') {
        this.problem.set(null);
      }
    } catch {
      // It only failed because we have left.
      if (this.line === line) {
        failed();
        this.problem.set(deviceProblem(device));
      }
    } finally {
      this.applying[device] = false;
    }
    // Whoever has gone on meanwhile gets the device where they are now.
    if (this.line && this.line !== line) await this.apply(device, wanted, failed, enable);
  }
}

/**
 * Plays a room or not, and sends your microphone to it or silence, as the
 * line lingers or not; with hear false, as the sound of the page is off, it
 * is not played either. Unlike muting, which LiveKit tells everybody in the
 * room, a disabled track simply sends silence.
 */
function quiet(line: Line, hear: boolean): void {
  for (const element of line.speakers.querySelectorAll('audio')) {
    element.muted = line.silent || !hear;
  }
  for (const publication of line.room.localParticipant.audioTrackPublications.values()) {
    const track = publication.track;
    if (track) track.mediaStreamTrack.enabled = !line.silent && !track.isMuted;
  }
}

async function close(line: Line): Promise<void> {
  line.room.removeAllListeners();
  line.speakers.remove();
  line.levels.close();
  await line.room.disconnect().catch(() => undefined);
}

function isPermanentVoiceError(error: unknown): boolean {
  if (!(error instanceof TextError)) return false;
  return (
    error.text.key === 'server.http.noVoice' ||
    error.text.key === 'server.http.notInRoom' ||
    error.text.key === 'server.http.noRoom'
  );
}

function deviceProblem(device: Device): Text {
  return {
    key: window.isSecureContext ? 'core.voice.blocked' : 'core.voice.https',
    args: { device },
  };
}

function collectVideos(room: Room): ReadonlyMap<string, VideoTrack> {
  const videos = new Map<string, VideoTrack>();
  const people: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
  for (const person of people) {
    for (const publication of person.videoTrackPublications.values()) {
      if (publication.videoTrack && !publication.isMuted) {
        videos.set(person.identity, publication.videoTrack);
      }
    }
  }
  return videos;
}

/**
 * Whose microphone is on, for everybody in the room. Microphones are the only
 * sound anybody sends here.
 */
function collectMics(room: Room): ReadonlyMap<string, boolean> {
  const mics = new Map<string, boolean>();
  const people: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
  for (const person of people) {
    const on = [...person.audioTrackPublications.values()].some((p) => !p.isMuted);
    mics.set(person.identity, on);
  }
  return mics;
}
