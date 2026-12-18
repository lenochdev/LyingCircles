import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { errorText } from '../core/core-text';
import { TranslatePipe } from '@ngx-translate/core';
import { Text } from '../core/i18n';
import { GameServer, ServerList, Sessions, roomPath } from '../core/sessions';
import { Entrance } from './entrance';
import { NameForm } from './name-form';
import { ServerNotice } from './server-notice';
import { ServerPicker, freeRooms } from './server-picker';

@Component({
  selector: 'app-home',
  imports: [Entrance, NameForm, ServerNotice, ServerPicker, TranslatePipe],
  template: `
    <app-entrance labelledBy="create-title">
      <h1 intro class="text-5xl font-bold tracking-tight text-balance">Lying Circles</h1>
      <p intro class="text-muted mt-4 max-w-prose text-lg text-pretty">
        {{ 'home.intro' | translate }}
      </p>
      <h2 id="create-title" class="panel-title">{{ 'home.create' | translate }}</h2>
      <p class="text-muted mb-4">{{ 'home.next' | translate }}</p>
      @if (list()?.central) {
        <app-server-picker
          [servers]="list()?.servers ?? []"
          [(selected)]="selected"
          (refresh)="refresh()"
        />
      }
      <app-name-form
        [action]="'home.open' | translate"
        [busy]="busy()"
        [error]="error()"
        (named)="create($event)"
      />
      @if (list()?.central) {
        <app-server-notice class="mt-4 block" />
      }
    </app-entrance>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements OnInit {
  private readonly sessions = inject(Sessions);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<Text | null>(null);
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
      this.error.set(errorText(error));
    }
  }

  protected async create(name: string): Promise<void> {
    if (this.list()?.central && !this.selected()) {
      this.error.set({ key: 'home.pickServer' });
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.router.navigateByUrl(roomPath(await this.sessions.create(name, this.selected())));
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
