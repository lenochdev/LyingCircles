import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sessions } from '../core/sessions';
import { NameForm } from '../home/name-form';
import { ServerNotice } from '../home/server-notice';
import { Table } from './table';

/** Entry point of a room link: lets people join first, then shows the table. */
@Component({
  selector: 'app-room-page',
  imports: [NameForm, RouterLink, ServerNotice, Table],
  template: `
    @if (token(); as token) {
      <app-table [room]="room()" [token]="token" (rejected)="forget()" />
    } @else {
      <main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
        <h1 class="text-3xl font-bold">Lying Circles</h1>
        @if (blocked(); as reason) {
          <p role="alert">{{ reason }}</p>
          <a routerLink="/" class="btn">Zur Startseite</a>
        } @else {
          <p class="text-muted">Du bist in eine Runde eingeladen.</p>
          <app-name-form
            action="Platz nehmen"
            [busy]="busy()"
            [error]="error()"
            (named)="join($event)"
          />
          @if (server()) {
            <app-server-notice />
          }
        }
      </main>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomPage implements OnInit {
  private readonly sessions = inject(Sessions);

  readonly code = input.required<string>();
  readonly server = input<string>();

  protected readonly room = computed(() => ({ server: this.server(), code: this.code() }));

  protected readonly token = signal<string | null>(null);
  protected readonly blocked = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.token.set(this.sessions.token(this.room()));
    if (!this.token()) void this.check();
  }

  /** The server does not know this room or token (any more), e.g. after a restart. */
  protected forget(): void {
    this.sessions.forget(this.room());
    this.token.set(null);
    void this.check();
  }

  protected async join(name: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.token.set(await this.sessions.join(this.room(), name));
    } catch (error) {
      this.error.set((error as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  private async check(): Promise<void> {
    try {
      const joinable = await this.sessions.isJoinable(this.room());
      if (!joinable) this.blocked.set('In diesem Raum läuft bereits eine Partie.');
    } catch (error) {
      this.blocked.set((error as Error).message);
    }
  }
}
