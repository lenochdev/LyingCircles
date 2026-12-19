import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { LucideHeadphones } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalPipe } from '../core/i18n';
import { RoomStore } from '../core/room-store';
import { Voice } from '../core/voice';

/**
 * Connects voice as soon as somebody comes into a room, if the browser allows
 * it without asking. Otherwise it asks for the click that the browser wants;
 * who has joined before cannot put it off, see Voice.
 */
@Component({
  selector: 'app-voice-prompt',
  imports: [LocalPipe, LucideHeadphones, TranslatePipe],
  template: `
    @if (shown()) {
      <section
        class="bg-panel border-line/50 pointer-events-auto w-[min(24rem,100vw-2rem)] rounded-xl border p-4 shadow-2xl"
        aria-labelledby="voice-prompt-title"
      >
        <h2 id="voice-prompt-title" class="flex items-center gap-2 font-semibold">
          <svg lucideHeadphones size="20"></svg>
          {{ 'room.voicePrompt.title' | translate }}
        </h2>
        <p class="text-muted mt-1 text-sm text-pretty">
          {{
            (voice.joinedBefore()
              ? 'room.voicePrompt.again'
              : listens()
                ? 'room.voicePrompt.listen'
                : 'room.voicePrompt.speak'
            ) | translate
          }}
        </p>
        <p role="alert" class="text-evil mt-1 text-sm empty:hidden">
          {{ voice.problem() | local }}
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <button type="button" class="btn btn-primary" (click)="voice.enable()">
            {{ (listens() ? 'room.voicePrompt.listenNow' : 'room.voicePrompt.join') | translate }}
          </button>
          <!-- Who has joined once stays: the voice chat is what the game lives on. -->
          @if (!voice.joinedBefore()) {
            <button type="button" class="btn btn-quiet" (click)="later.set(true)">
              {{ 'room.voicePrompt.later' | translate }}
            </button>
          }
        </div>
      </section>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoicePrompt {
  private readonly store = inject(RoomStore);
  protected readonly voice = inject(Voice);

  protected readonly listens = computed(() => this.store.state()?.you.listens ?? false);
  /** Set once the voice has been turned on by itself, or could not be. */
  private readonly tried = signal(false);
  protected readonly later = signal(false);
  protected readonly shown = computed(
    () =>
      this.tried() &&
      (!this.later() || this.voice.joinedBefore()) &&
      this.voice.status() === 'off' &&
      this.store.status() === 'open',
  );

  private started = false;

  constructor() {
    effect(() => {
      const you = this.store.state()?.you;
      if (!you || this.started) return;
      this.started = true;
      untracked(() => {
        void this.voice.enableIfAllowed(!you.listens).finally(() => this.tried.set(true));
      });
    });
  }
}
