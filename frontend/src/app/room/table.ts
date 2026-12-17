import {
  ChangeDetectionStrategy,
  Component,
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
import { RoomStore } from '../core/room-store';
import { RoomRef } from '../core/sessions';
import { Voice } from '../core/voice';
import { ENGINES, backdropOf } from '../games/registry';
import { Backdrop } from '../home/backdrop';
import { Contacts } from './contact/contacts';
import { Invitations } from './contact/invitations';
import { OpenMenu } from './menu';

/** Keeps the connection of a room and shows whatever is played in it. */
@Component({
  selector: 'app-table',
  imports: [Backdrop, Invitations, NgComponentOutlet, RouterLink],
  providers: [Contacts, OpenMenu, RoomStore, Voice],
  template: `
    <!-- The same picture as behind the circle, see board.ts, until a game shows it there. -->
    @if (store.status() === 'removed') {
      <app-backdrop [src]="picture().src" [focus]="picture().focus" [dim]="0.8" />
      <main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
        <h1 class="text-2xl font-bold">Du bist nicht mehr in diesem Raum</h1>
        <p class="text-muted">Die Leitung hat deinen Platz freigegeben.</p>
        <a routerLink="/" class="btn">Zur Startseite</a>
      </main>
    } @else if (view(); as view) {
      <ng-container *ngComponentOutlet="view" />
    } @else {
      <app-backdrop [src]="picture().src" [focus]="picture().focus" [dim]="0.8" />
      <main class="flex min-h-dvh items-center justify-center p-6">
        <h1 class="text-xl">Verbindung wird aufgebaut …</h1>
      </main>
    }
    <div
      class="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex flex-col items-center gap-2 px-4 xl:bottom-4"
    >
      <app-invitations />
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

  readonly room = input.required<RoomRef>();
  readonly token = input.required<string>();
  readonly rejected = output<void>();

  private readonly loaded = signal<{ engine: string; view: Type<unknown> } | null>(null);
  /** The view of the current game, once it has been loaded. */
  protected readonly view = computed(() => {
    const loaded = this.loaded();
    return loaded?.engine === this.store.kind()?.engine ? loaded?.view : undefined;
  });
  protected readonly picture = computed(() => backdropOf(this.store.kind()));
  protected readonly notice = computed(() =>
    this.store.status() === 'lost' && this.store.state()
      ? 'Verbindung unterbrochen. Neuer Versuch läuft …'
      : this.store.error(),
  );

  constructor() {
    effect(() => {
      const status = this.store.status();
      if (status === 'rejected') this.rejected.emit();
      this.voice.follow(status === 'removed' ? undefined : this.store.state()?.you.space);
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

  private async load(engine: string): Promise<void> {
    if (this.loaded()?.engine === engine) return;
    try {
      const view = await ENGINES[engine]();
      if (this.store.kind()?.engine === engine) this.loaded.set({ engine, view });
    } catch {
      this.store.showError('Dieses Spiel lässt sich nicht anzeigen. Lade die Seite neu.');
    }
  }
}
