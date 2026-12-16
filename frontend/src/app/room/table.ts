import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoomStore } from '../core/room-store';
import { RoomRef } from '../core/sessions';
import { Voice } from '../core/voice';
import { Controls } from '../leader/controls';
import { NightList } from '../leader/night-list';
import { PersonEditor } from '../leader/person-editor';
import { Setup } from '../leader/setup';
import { Circle } from './circle';
import { DayLog } from './day-log';
import { RoleBook } from './role-book';
import { RoleCard } from './role-card';
import { Spaces } from './spaces';
import { Thread } from './thread';
import { VoiceBar } from './voice-bar';

@Component({
  selector: 'app-table',
  imports: [
    Circle,
    Controls,
    DayLog,
    NightList,
    PersonEditor,
    RoleBook,
    RoleCard,
    RouterLink,
    Setup,
    Spaces,
    Thread,
    VoiceBar,
  ],
  providers: [RoomStore, Voice],
  template: `
    @if (store.status() === 'removed') {
      <main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
        <h1 class="text-2xl font-bold">Du bist nicht mehr in diesem Raum</h1>
        <p class="text-muted">Die Spielleitung hat deinen Platz freigegeben.</p>
        <a routerLink="/" class="btn">Zur Startseite</a>
      </main>
    } @else if (store.state(); as state) {
      <main class="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div class="lg:sticky lg:top-4 lg:self-start">
          <app-circle [(selected)]="selected" />
        </div>
        <div class="flex flex-col gap-4 *:empty:hidden">
          <app-voice-bar />
          @if (state.you.isLeader) {
            @if (state.phase === 'lobby') {
              <app-setup [room]="room()" />
            } @else {
              <app-controls />
            }
            @if (selectedPlayer(); as person) {
              <app-person-editor [person]="person" (closed)="selected.set(null)" />
            }
            @if (state.phase === 'night') {
              <app-night-list (picked)="selected.set($event)" />
            }
          } @else {
            <app-role-card />
            <section class="panel" aria-labelledby="thread-title">
              <h2 id="thread-title" class="panel-title">Spielleitung</h2>
              <app-thread />
            </section>
          }
          <app-spaces />
          <app-day-log />
          <app-role-book />
        </div>
      </main>
    } @else {
      <main class="flex min-h-dvh items-center justify-center p-6">
        <h1 class="text-xl">Verbindung wird aufgebaut …</h1>
      </main>
    }
    <div
      role="status"
      class="pointer-events-none fixed inset-x-0 bottom-4 flex justify-center px-4"
    >
      @if (notice(); as notice) {
        <p class="bg-ink text-night rounded-lg px-4 py-2 font-medium shadow-lg">{{ notice }}</p>
      }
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

  protected readonly selected = signal<string | null>(null);
  protected readonly selectedPlayer = computed(() =>
    this.store.players().find((p) => p.id === this.selected()),
  );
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
  }

  ngOnInit(): void {
    this.voice.configure(this.room(), this.token());
    this.store.connect(this.room(), this.token());
  }
}
