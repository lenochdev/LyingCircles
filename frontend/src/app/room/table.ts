import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  OnInit,
  Type,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { RoomStore } from '../core/room-store';
import { RoomSounds } from './room-sounds';
import { RoomRef } from '../core/sessions';
import { Voice } from '../core/voice';
import { ENGINES, backdropOf } from '../games/registry';
import { Backdrop } from '../home/backdrop';
import { CallBack } from './call-back';
import { ClaimHost } from './claim-host';
import { Contacts } from './contact/contacts';
import { Invitations } from './contact/invitations';
import { Keyboard, Shortcuts } from './keyboard';
import { OpenMenu } from './menu';
import { VoicePrompt } from './voice-prompt';

/** Keeps the connection of a room and shows whatever is played in it. */
@Component({
  selector: 'app-table',
  imports: [
    Backdrop,
    CallBack,
    ClaimHost,
    Invitations,
    Keyboard,
    NgComponentOutlet,
    RouterLink,
    TranslatePipe,
    VoicePrompt,
  ],
  providers: [Contacts, OpenMenu, RoomSounds, RoomStore, Shortcuts, Voice],
  template: `
    <!-- The same picture as behind the circle, see board.ts, until a game shows it there. -->
    @if (store.status() === 'removed') {
      <app-backdrop [src]="picture().src" [focus]="picture().focus" [dim]="0.8" />
      <main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
        <h1 class="text-2xl font-bold">{{ 'room.table.removed' | translate }}</h1>
        <p class="text-muted">{{ 'room.table.freed' | translate }}</p>
        <a routerLink="/" class="btn">{{ 'room.table.home' | translate }}</a>
      </main>
    } @else if (view(); as view) {
      <ng-container *ngComponentOutlet="view" />
    } @else {
      <app-backdrop [src]="picture().src" [focus]="picture().focus" [dim]="0.8" />
      <main class="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        @if (broken()) {
          <h1 class="text-xl text-balance">{{ 'room.table.broken' | translate }}</h1>
          <button type="button" class="btn btn-primary" (click)="reload()">
            {{ 'room.table.reload' | translate }}
          </button>
        } @else {
          <h1 class="text-xl">{{ 'room.table.connecting' | translate }}</h1>
        }
      </main>
    }
    <div
      class="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex flex-col items-center gap-2 px-4 xl:bottom-4"
    >
      <app-voice-prompt />
      @if (store.status() === 'open') {
        <app-call-back />
        <app-claim-host />
        <app-invitations />
        <app-keyboard />
      }
      <div role="status">
        @if (notice(); as notice) {
          <p class="bg-ink text-night rounded-lg px-4 py-2 font-medium shadow-lg">{{ notice }}</p>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Table implements OnInit {
  protected readonly store = inject(RoomStore);
  private readonly voice = inject(Voice);
  /** Only there to make its sounds. */
  protected readonly sounds = inject(RoomSounds);
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);

  readonly room = input.required<RoomRef>();
  readonly token = input.required<string>();
  readonly rejected = output<void>();

  private readonly loaded = signal<{ engine: string; view: Type<unknown> } | null>(null);
  /**
   * Set if the view of the game could not be loaded, as after the server was updated:
   * then the page has to load the new one.
   */
  protected readonly broken = signal(false);
  /** The view of the current game, once it has been loaded. */
  protected readonly view = computed(() => {
    const loaded = this.loaded();
    return loaded?.engine === this.store.kind()?.engine ? loaded?.view : undefined;
  });
  protected readonly picture = computed(() => backdropOf(this.store.kind()));
  protected readonly notice = computed(() =>
    this.store.status() === 'lost' && this.store.state()
      ? this.i18n.t('room.table.lost')
      : this.i18n.local(this.store.error()),
  );

  constructor() {
    effect(() => {
      const status = this.store.status();
      if (status === 'rejected') this.rejected.emit();
      const you = this.store.state()?.you;
      this.voice.follow(
        status === 'removed' || !you
          ? undefined
          : {
              space: you.space,
              id: you.id,
              speaks: !you.listens,
              linger: you.linger,
              pictures: this.store.pictures(),
            },
      );
    });
    effect(() => {
      const engine = this.store.kind()?.engine;
      if (engine) untracked(() => void this.load(engine));
    });
  }

  ngOnInit(): void {
    this.voice.configure(this.room(), this.token());
    this.store.connect(this.room(), this.token());
  }

  protected reload(): void {
    this.document.location.reload();
  }

  private async load(engine: string): Promise<void> {
    if (this.loaded()?.engine === engine) return;
    this.broken.set(false);
    try {
      const loader = ENGINES[engine];
      if (!loader) throw new Error(`Unknown engine: ${engine}`);
      const view = await loader();
      if (this.store.kind()?.engine === engine) this.loaded.set({ engine, view });
    } catch {
      if (this.store.kind()?.engine === engine) this.broken.set(true);
    }
  }
}
