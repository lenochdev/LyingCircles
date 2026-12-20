import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  LucideDynamicIcon,
  LucideHeadphoneOff,
  LucideHeadphones,
  LucideMic,
  LucideMicOff,
  LucideVideo,
  LucideVideoOff,
} from '@lucide/angular';
import { I18n, LocalPipe } from '../core/i18n';
import { RoomStore } from '../core/room-store';
import { Sound } from '../core/sound';
import { Voice } from '../core/voice';

/**
 * Hearing, speaking and the camera, each a switch of its own at the start of the
 * menus at the top. Hearing joins the voice chat with the first click and then
 * turns the sound of the page on and off; where the browser holds the sound back,
 * it brings it. The microphone and the camera switch at once, before joining too,
 * so that you can join muted. The gallery only hears and sees, so it has no
 * microphone or camera.
 * Once joined, there is no way out of the voice chat, see Voice.
 */
@Component({
  selector: 'app-voice-buttons',
  imports: [LocalPipe, LucideDynamicIcon],
  template: `
    <span class="relative flex gap-2">
      <button
        type="button"
        class="btn btn-icon relative"
        aria-keyshortcuts="-"
        [class.animate-pulse]="voice.status() === 'connecting'"
        [disabled]="voice.status() === 'connecting'"
        [attr.aria-pressed]="hears()"
        [attr.aria-label]="hearing().label"
        [title]="hearing().label"
        (click)="hear()"
      >
        <svg [lucideIcon]="hears() ? headphones : headphoneOff"></svg>
        @if (hearing().alert) {
          <span
            class="bg-lamp text-night absolute -top-1.5 -right-1.5 min-w-5 rounded-full px-1 text-xs leading-5 font-bold"
            aria-hidden="true"
            >!</span
          >
        }
      </button>
      @if (!listens()) {
        <button
          type="button"
          class="btn btn-icon"
          aria-keyshortcuts="."
          [class.text-muted]="voice.status() !== 'on'"
          [attr.aria-pressed]="voice.micOn()"
          [attr.aria-label]="micLabel()"
          [title]="micLabel()"
          (click)="speak()"
        >
          <svg [lucideIcon]="voice.micOn() ? mic : micOff"></svg>
        </button>
        <button
          type="button"
          class="btn btn-icon"
          aria-keyshortcuts=","
          [class.text-muted]="voice.status() !== 'on'"
          [attr.aria-pressed]="voice.cameraOn()"
          [attr.aria-label]="cameraLabel()"
          [title]="cameraLabel()"
          (click)="film()"
        >
          <svg [lucideIcon]="voice.cameraOn() ? video : videoOff"></svg>
        </button>
      }
      @if (voice.problem(); as problem) {
        <p
          role="alert"
          class="bg-panel border-line/50 text-evil absolute top-full left-0 z-20 mt-2 w-64 rounded-lg border p-2 text-sm text-pretty shadow-lg"
        >
          {{ problem | local }}
        </p>
      }
    </span>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoiceButtons {
  private readonly store = inject(RoomStore);
  protected readonly voice = inject(Voice);
  private readonly sound = inject(Sound);
  private readonly i18n = inject(I18n);

  protected readonly headphones = LucideHeadphones;
  protected readonly headphoneOff = LucideHeadphoneOff;
  protected readonly mic = LucideMic;
  protected readonly micOff = LucideMicOff;
  protected readonly video = LucideVideo;
  protected readonly videoOff = LucideVideoOff;

  /** Whether you only hear and see the others, as the gallery does. */
  protected readonly listens = computed(() => this.store.state()?.you.listens ?? false);
  /** Whether the voices of the others reach you. */
  protected readonly hears = computed(
    () => this.voice.status() === 'on' && this.sound.on() && !this.voice.blocked(),
  );
  protected readonly hearing = computed(() => {
    const t = (key: string) => this.i18n.t(`room.voice.${key}`);
    const key = (label: string, keyName: string) =>
      this.i18n.t('room.keys.with', { action: label, key: keyName });
    switch (this.voice.status()) {
      case 'off':
        return { label: t('join'), alert: !!this.voice.problem() };
      case 'connecting':
        return { label: t('connecting'), alert: false };
      default: {
        const state = this.voice.blocked() ? 'blocked' : this.sound.on() ? 'on' : 'off';
        return {
          label: key(this.i18n.t(`room.sound.${state}`), '-'),
          alert: this.voice.blocked() || !!this.voice.problem(),
        };
      }
    }
  });
  protected readonly micLabel = computed(() =>
    this.label(this.voice.micOn() ? 'room.voice.micOn' : 'room.voice.micOff', '.'),
  );
  protected readonly cameraLabel = computed(() =>
    this.label(this.voice.cameraOn() ? 'room.voice.cameraOn' : 'room.voice.cameraOff', ','),
  );

  private label(action: string, key: string): string {
    return this.i18n.t('room.keys.with', { action: this.i18n.t(action), key });
  }

  protected hear(): void {
    if (this.voice.status() === 'off') void this.voice.enable();
    else void this.voice.toggleSound();
  }

  protected speak(): void {
    void this.voice.toggleMic();
  }

  protected film(): void {
    void this.voice.toggleCamera();
  }
}
