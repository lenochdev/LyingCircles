import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { errorText } from '../core/core-text';
import { TranslatePipe } from '@ngx-translate/core';
import { Text } from '../core/i18n';
import { Sessions, roomPath } from '../core/sessions';
import { Activity } from './activity';
import { Entrance } from './entrance';
import { NameForm } from './name-form';

@Component({
  selector: 'app-home',
  imports: [Activity, Entrance, NameForm, TranslatePipe],
  template: `
    <app-entrance labelledBy="create-title">
      <h1 intro class="text-5xl font-bold tracking-tight text-balance">Lying Circles</h1>
      <p intro class="text-muted mt-4 max-w-prose text-lg text-pretty">
        {{ 'home.intro' | translate }}
      </p>
      <app-activity intro class="mt-4 block" />
      <h2 id="create-title" class="panel-title">{{ 'home.create' | translate }}</h2>
      <p class="text-muted mb-4">{{ 'home.next' | translate }}</p>
      <app-name-form
        [action]="'home.open' | translate"
        [busy]="busy()"
        [error]="error()"
        (named)="create($event)"
      />
    </app-entrance>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly sessions = inject(Sessions);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<Text | null>(null);

  protected async create(name: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.router.navigateByUrl(roomPath(await this.sessions.create(name)));
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
