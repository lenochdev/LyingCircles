import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { GameServer, ServerList, Sessions, roomPath } from '../core/sessions';
import { NameForm } from './name-form';
import { ServerNotice } from './server-notice';
import { ServerPicker, freeRooms } from './server-picker';

@Component({
  selector: 'app-home',
  imports: [NameForm, ServerNotice, ServerPicker],
  template: `
    <main
      class="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center gap-10 p-6 md:flex-row md:items-center"
    >
      <div class="flex-1">
        <h1 class="text-5xl font-bold tracking-tight text-balance">Lying Circles</h1>
        <p class="text-muted mt-4 max-w-prose text-lg text-pretty">
          Ihr sitzt im Kreis, und einige von euch lügen. Redet miteinander und findet heraus, wem
          ihr glauben könnt. Es gibt mehrere Spiele für 3 bis 20 Personen, mit und ohne
          Spielleitung. Wechseln könnt ihr nach jeder Partie, im selben Raum.
        </p>
      </div>
      <section class="panel w-full md:w-80" aria-labelledby="create-title">
        <h2 id="create-title" class="panel-title">Neuen Raum öffnen</h2>
        <p class="text-muted mb-4">
          Danach bekommst du einen Link zum Einladen und wählst, was ihr spielt.
        </p>
        @if (list()?.central) {
          <app-server-picker
            [servers]="list()?.servers ?? []"
            [(selected)]="selected"
            (refresh)="refresh()"
          />
        }
        <app-name-form
          action="Raum öffnen"
          [busy]="busy()"
          [error]="error()"
          (named)="create($event)"
        />
        @if (list()?.central) {
          <app-server-notice class="mt-4 block" />
        }
      </section>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements OnInit {
  private readonly sessions = inject(Sessions);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly list = signal<ServerList | null>(null);
  protected readonly selected = signal<string | undefined>(undefined);

  ngOnInit(): void {
    void this.refresh();
  }

  protected async refresh(): Promise<void> {
    this.error.set(null);
    try {
      const list = await this.sessions.servers();
      this.list.set(list);
      const open = list.servers.filter((server: GameServer) => freeRooms(server) > 0);
      if (!open.some((server) => server.id === this.selected())) this.selected.set(open[0]?.id);
    } catch (error) {
      this.error.set((error as Error).message);
    }
  }

  protected async create(name: string): Promise<void> {
    if (this.list()?.central && !this.selected()) {
      this.error.set('Wähle zuerst einen freien Spielserver.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.router.navigateByUrl(roomPath(await this.sessions.create(name, this.selected())));
    } catch (error) {
      this.error.set((error as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
