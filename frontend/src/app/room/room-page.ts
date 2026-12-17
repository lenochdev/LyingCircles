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
import { Entrance } from '../home/entrance';
import { NameForm } from '../home/name-form';
import { ServerNotice } from '../home/server-notice';
import { Table } from './table';

/** Entry point of a room link: lets people join first, then shows the table. */
@Component({
  selector: 'app-room-page',
  imports: [Entrance, NameForm, RouterLink, ServerNotice, Table],
  template: `
    @if (token(); as token) {
      <app-table [room]="room()" [token]="token" (rejected)="forget()" />
    } @else {
      <app-entrance>
        <h1 intro class="text-5xl font-bold tracking-tight text-balance">Lying Circles</h1>
        @if (!blocked()) {
          <p intro class="text-muted mt-4 text-lg text-pretty">Du bist in eine Runde eingeladen.</p>
        }
        @if (blocked(); as reason) {
          <p role="alert" class="mb-4">{{ reason }}</p>
          <a routerLink="/" class="btn w-full">Zur Startseite</a>
        } @else {
          <app-name-form
            action="Platz nehmen"
            [busy]="busy()"
            [error]="error()"
            (named)="join($event)"
          />
          @if (server()) {
            <app-server-notice class="mt-4 block" />
          }
        }
      </app-entrance>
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
