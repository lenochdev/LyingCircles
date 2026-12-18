import { Injectable, OnDestroy, WritableSignal, signal } from '@angular/core';
import type {
  LocalParticipant,
  Participant,
  RemoteTrack,
  Room,
  TrackPublication,
  VideoTrack,
} from 'livekit-client';
import { TextError } from './core-text';
import { Text } from './i18n';
import { RoomRef, request, roomUrl } from './sessions';
import { Levels } from './voice-levels';

type Device = 'mic' | 'camera';

export type VoiceStatus = 'off' | 'connecting' | 'on';

const RETRY_MS = 1500;
const MAX_ATTEMPTS = 4;
/** Set while somebody has turned voice off themselves, so that it stays off. */
const OFF_KEY = 'lying-circles:voice-off';

/** Where somebody is heard, as who, and whether others hear them there. */
export interface Place {
  space: string;
  id: string;
  speaks: boolean;
}

function placeKey({ space, id, speaks }: Place): string {
  return `${space} ${id} ${speaks}`;
}

/**
 * Keeps the voice connection in the space the person is in. Each space is a
 * separate LiveKit room, so changing spaces means leaving one and joining another.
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
  /** Whether you only hear and see the others, as the gallery does. */
  readonly listening = signal(false);
  /** Whether the person has turned voice off themselves, so that it stays off. */
  readonly turnedOff = signal(localStorage.getItem(OFF_KEY) !== null);

  private ref?: RoomRef;
  private token = '';
  private enabled = false;
  private place?: Place;
  private room?: Room;
  /** The place of the room, see placeKey. */
  private joined?: string;
  /** Holds the audio elements of the current room and is dropped with it. */
  private speakers?: HTMLElement;
  /** Measures the sound of the current room and is dropped with it. */
  private levels?: Levels;
  private busy = false;
  private retry?: ReturnType<typeof setTimeout>;

  configure(ref: RoomRef, token: string): void {
    this.ref = ref;
    this.token = token;
  }

  /** Must be called from a click, otherwise browsers block the audio. */
  enable(): Promise<void> {
    this.enabled = true;
    this.problem.set(null);
    this.turnedOff.set(false);
    localStorage.removeItem(OFF_KEY);
    return this.sync();
  }

  disable(): Promise<void> {
    this.enabled = false;
    return this.sync();
  }

  /** Turns voice off until it is turned on again, also in other rooms. */
  leaveForGood(): Promise<void> {
    this.turnedOff.set(true);
    localStorage.setItem(OFF_KEY, '1');
    return this.disable();
  }

  /**
   * Turns voice on if the browser lets it play sound and, for speaking, use
   * the microphone without asking. Otherwise the person has to click.
   */
  async enableIfAllowed(speaks: boolean): Promise<boolean> {
    if (this.enabled || this.turnedOff() || !navigator.userActivation?.hasBeenActive) return false;
    if (speaks) {
      const state = await navigator.permissions
        ?.query({ name: 'microphone' as PermissionName })
        .then((status) => status.state)
        .catch(() => 'prompt');
      if (state !== 'granted') return false;
    }
    await this.enable();
    return true;
  }

  follow(place: Place | undefined): void {
    this.place = place;
    void this.sync();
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
    void this.disable();
  }

  private goal(): string | undefined {
    return this.enabled && this.place ? placeKey(this.place) : undefined;
  }

  private async sync(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    clearTimeout(this.retry);
    let attempts = 0;
    try {
      while (this.goal() !== this.joined) {
        const goal = this.goal();
        await this.leave();
        if (goal === undefined) continue;
        try {
          await this.join();
        } catch (error) {
          // The server throws people out of a space they were sent away from,
          // even while they are still connecting to it.
          if (this.goal() !== goal) continue;
          if (++attempts === MAX_ATTEMPTS) throw error;
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
          continue;
        }
        // The server was ahead of us; the matching state is on its way.
        if (this.joined !== goal) break;
      }
    } catch (error) {
      this.enabled = false;
      await this.leave();
      this.problem.set(error instanceof TextError ? error.text : { key: 'core.voice.failed' });
    } finally {
      this.busy = false;
      this.status.set(this.room ? 'on' : this.enabled ? 'connecting' : 'off');
    }
  }

  private async join(): Promise<void> {
    const ref = this.ref;
    const id = this.place?.id;
    if (!ref || !id) return;
    this.status.set('connecting');
    const grant = await request<{ space: string; speaks: boolean; token: string }>(
      `${roomUrl(ref)}/voice`,
      {},
      this.token,
    );
    const { DisconnectReason, Room, RoomEvent, VideoPresets } = await import('livekit-client');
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
    this.speakers = speakers;
    // LiveKit detaches elements before it reports the end of a track, so
    // track.detach() would no longer return them.
    const elements = new Map<RemoteTrack, HTMLElement>();
    const refreshVideos = () => this.videos.set(collectVideos(room));
    const levels = new Levels((speaking) => this.speaking.set(speaking));
    this.levels = levels;
    const measure = (publication: TrackPublication, participant: Participant) => {
      const track = publication.track;
      if (track?.kind === 'audio') {
        levels.add(publication.trackSid, participant.identity, track.mediaStreamTrack);
      }
    };
    room
      .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (track.kind === 'audio') {
          const element = track.attach();
          elements.set(track, element);
          speakers.append(element);
          measure(publication, participant);
        }
        refreshVideos();
      })
      .on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        elements.get(track)?.remove();
        elements.delete(track);
        levels.remove(publication.trackSid);
        refreshVideos();
      })
      .on(RoomEvent.LocalTrackPublished, (publication, participant) => {
        measure(publication, participant);
        refreshVideos();
      })
      .on(RoomEvent.LocalTrackUnpublished, (publication) => {
        levels.remove(publication.trackSid);
        refreshVideos();
      })
      .on(RoomEvent.TrackMuted, refreshVideos)
      .on(RoomEvent.TrackUnmuted, (publication, participant) => {
        // A microphone that had stopped comes back as a new track.
        measure(publication, participant);
        refreshVideos();
      })
      // Only if the browser does not let us measure the sound ourselves.
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (!levels.working) this.speaking.set(new Set(speakers.map((p) => p.identity)));
      })
      .on(RoomEvent.Disconnected, (reason) => {
        if (this.room !== room) return; // we left on purpose
        this.clear();
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
          this.enabled = false;
          this.status.set('off');
          this.problem.set({ key: 'core.voice.otherTab' });
          return;
        }
        // Usually we were moved and the new state follows within moments.
        this.status.set('connecting');
        this.retry = setTimeout(() => void this.sync(), RETRY_MS);
      });

    // LiveKit names its own TURN server, for networks that block the direct way.
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    try {
      await room.connect(`${scheme}://${location.host}`, grant.token);
    } catch {
      throw new TextError({ key: 'core.voice.unreachable' });
    }
    this.room = room;
    this.joined = placeKey({ space: grant.space, id, speaks: grant.speaks });
    this.listening.set(!grant.speaks);
    // Devices take a moment to open. Nobody has to wait for them, least of all
    // somebody who is moved on in the meantime.
    void this.applyMic();
    void this.applyCamera();
  }

  private async leave(): Promise<void> {
    const room = this.room;
    this.clear();
    await room?.disconnect();
  }

  private clear(): void {
    this.room = undefined;
    this.joined = undefined;
    this.listening.set(false);
    this.speakers?.remove();
    this.speakers = undefined;
    this.levels?.close();
    this.levels = undefined;
    this.speaking.set(new Set());
    this.videos.set(new Map());
  }

  private applyMic(): Promise<void> {
    return this.apply(this.micOn, 'mic', (local, on) => local.setMicrophoneEnabled(on));
  }

  private applyCamera(): Promise<void> {
    return this.apply(this.cameraOn, 'camera', (local, on) => local.setCameraEnabled(on));
  }

  private async apply(
    wanted: WritableSignal<boolean>,
    device: Device,
    enable: (local: LocalParticipant, on: boolean) => Promise<unknown>,
  ): Promise<void> {
    const room = this.room;
    if (!room || this.listening()) return;
    try {
      let on: boolean;
      do {
        on = wanted();
        await enable(room.localParticipant, on);
        // It may have been switched off while the device was still opening.
      } while (this.room === room && wanted() !== on);
    } catch {
      if (this.room !== room) return; // it only failed because we have left
      wanted.set(false);
      this.problem.set(deviceProblem(device));
    }
  }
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
