import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Sessions } from '../core/sessions';
import { NameForm } from './name-form';

@Component({
  selector: 'app-home',
  imports: [NameForm],
  template: `
    <main
      class="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center gap-10 p-6 md:flex-row md:items-center"
    >
      <div class="flex-1">
        <h1 class="text-5xl font-bold tracking-tight text-balance">Lying Circles</h1>
        <p class="text-muted mt-4 max-w-prose text-lg text-pretty">
          Ihr sitzt im Kreis, und einige von euch lügen. Redet miteinander, zieht euch zu zweit in
          Nebenräume zurück und findet heraus, wem ihr glauben könnt. Eine Person leitet die Partie.
        </p>
      </div>
      <section class="panel w-full md:w-80" aria-labelledby="create-title">
        <h2 id="create-title" class="panel-title">Neuen Raum öffnen</h2>
        <p class="text-muted mb-4">
          Du übernimmst die Spielleitung. Danach bekommst du einen Link zum Einladen.
        </p>
        <app-name-form
          action="Raum öffnen"
          [busy]="busy()"
          [error]="error()"
          (named)="create($event)"
        />
      </section>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly sessions = inject(Sessions);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async create(name: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const { code } = await this.sessions.create(name);
      await this.router.navigate(['/r', code]);
    } catch (error) {
      this.error.set((error as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
