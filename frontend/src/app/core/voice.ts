import { Injectable, OnDestroy, WritableSignal, signal } from '@angular/core';
import type { LocalParticipant, Participant, RemoteTrack, Room, VideoTrack } from 'livekit-client';
import { RoomRef, request, roomUrl, serverPath } from './sessions';

export type VoiceStatus = 'off' | 'connecting' | 'on';

const RETRY_MS = 1500;
const MAX_ATTEMPTS = 4;

/**
 * Keeps the voice connection in the space the person is in. Each space is a
 * separate LiveKit room, so changing spaces means leaving one and joining another.
 */
@Injectable()
export class Voice implements OnDestroy {
  readonly status = signal<VoiceStatus>('off');
  readonly problem = signal<string | null>(null);
  readonly micOn = signal(true);
  readonly cameraOn = signal(false);
  readonly speaking = signal<ReadonlySet<string>>(new Set());
  readonly videos = signal<ReadonlyMap<string, VideoTrack>>(new Map());

  private ref?: RoomRef;
  private token = '';
  private enabled = false;
  private space?: string;
  private room?: Room;
  private roomSpace?: string;
  /** Holds the audio elements of the current room and is dropped with it. */
  private speakers?: HTMLElement;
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
    return this.sync();
  }

  disable(): Promise<void> {
    this.enabled = false;
    return this.sync();
  }

  follow(space: string | undefined): void {
    this.space = space;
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
    return this.enabled ? this.space : undefined;
  }

  private async sync(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    clearTimeout(this.retry);
    let attempts = 0;
    try {
      while (this.goal() !== this.roomSpace) {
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
        if (this.roomSpace !== goal) break;
      }
    } catch (error) {
      this.enabled = false;
      await this.leave();
      this.problem.set(
        error instanceof Error ? error.message : 'Die Sprachverbindung ist fehlgeschlagen.',
      );
    } finally {
      this.busy = false;
      this.status.set(this.room ? 'on' : this.enabled ? 'connecting' : 'off');
    }
  }

  private async join(): Promise<void> {
    const ref = this.ref;
    if (!ref) return;
    this.status.set('connecting');
    const [grant, iceServers] = await Promise.all([
      request<{ space: string; token: string }>(`${roomUrl(ref)}/voice`, {}, this.token),
      ref.server ? relays() : undefined,
    ]);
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
    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === 'audio') {
          const element = track.attach();
          elements.set(track, element);
          speakers.append(element);
        }
        refreshVideos();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        elements.get(track)?.remove();
        elements.delete(track);
        refreshVideos();
      })
      .on(RoomEvent.LocalTrackPublished, refreshVideos)
      .on(RoomEvent.LocalTrackUnpublished, refreshVideos)
      .on(RoomEvent.TrackMuted, refreshVideos)
      .on(RoomEvent.TrackUnmuted, refreshVideos)
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) =>
        this.speaking.set(new Set(speakers.map((p) => p.identity))),
      )
      .on(RoomEvent.Disconnected, (reason) => {
        if (this.room !== room) return; // we left on purpose
        this.clear();
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
          this.enabled = false;
          this.status.set('off');
          this.problem.set('Die Sprache läuft jetzt in einem anderen Tab.');
          return;
        }
        // Usually we were moved and the new state follows within moments.
        this.status.set('connecting');
        this.retry = setTimeout(() => void this.sync(), RETRY_MS);
      });

    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    try {
      await room.connect(
        `${scheme}://${location.host}${serverPath(ref.server)}`,
        grant.token,
        iceServers && { rtcConfig: { iceServers } },
      );
    } catch {
      throw new Error('Der Sprachserver ist nicht erreichbar.');
    }
    this.room = room;
    this.roomSpace = grant.space;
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
    this.roomSpace = undefined;
    this.speakers?.remove();
    this.speakers = undefined;
    this.speaking.set(new Set());
    this.videos.set(new Map());
  }

  private applyMic(): Promise<void> {
    return this.apply(this.micOn, 'das Mikrofon', (local, on) => local.setMicrophoneEnabled(on));
  }

  private applyCamera(): Promise<void> {
    return this.apply(this.cameraOn, 'die Kamera', (local, on) => local.setCameraEnabled(on));
  }

  private async apply(
    wanted: WritableSignal<boolean>,
    device: string,
    enable: (local: LocalParticipant, on: boolean) => Promise<unknown>,
  ): Promise<void> {
    const room = this.room;
    if (!room) return;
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

/** TURN servers of the central site, for networks that block the direct way. */
async function relays(): Promise<RTCIceServer[] | undefined> {
  try {
    const { iceServers } = await request<{ iceServers: RTCIceServer[] }>('/api/turn', {});
    return iceServers.length ? iceServers : undefined;
  } catch {
    return undefined; // most people do not need them
  }
}

function deviceProblem(device: string): string {
  return window.isSecureContext
    ? `Der Browser gibt ${device} nicht frei. Prüfe die Berechtigung für diese Seite.`
    : `Browser geben ${device} nur über HTTPS frei.`;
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
