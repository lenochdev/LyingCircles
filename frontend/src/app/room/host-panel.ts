import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../core/room-store';
import { SettingsButton } from './settings';

/** What hosts do in games that the server leads: start, keep going and end. */
@Component({
  selector: 'app-host-panel',
  imports: [SettingsButton],
  template: `
    <section class="panel" aria-labelledby="host-title">
      <h2 id="host-title" class="panel-title">Partie</h2>
      @switch (store.state()?.stage) {
        @case ('lobby') {
          <p class="mb-3 text-pretty">{{ store.kind()?.name }}</p>
          <app-settings-button class="mb-2" text="Spiel einstellen" />
          <button
            type="button"
            class="btn btn-primary w-full"
            [disabled]="!!problem()"
            (click)="store.send({ type: 'start' })"
          >
            Partie beginnen
          </button>
          <p class="text-muted mt-2 text-sm text-pretty empty:hidden">{{ problem() }}</p>
        }
        @case ('running') {
          @for (person of absent(); track person.id) {
            <p class="text-pretty">{{ person.name }} ist nicht verbunden, und alle warten.</p>
            <button
              type="button"
              class="btn mt-1 mb-3 w-full"
              (click)="store.send({ type: 'skip', target: person.id })"
            >
              Zufällig für {{ person.name }} weitermachen
            </button>
          }
          <details>
            <summary class="text-muted">Partie abbrechen</summary>
            <p class="text-muted my-2 text-sm text-pretty">
              Alle kommen zurück in den Warteraum, niemand gewinnt.
            </p>
            <button type="button" class="btn" (click)="store.send({ type: 'reset' })">
              Jetzt abbrechen
            </button>
          </details>
        }
        @case ('ended') {
          <div class="flex flex-col gap-2">
            <button type="button" class="btn btn-primary" (click)="again()">
              Noch eine Partie
            </button>
            <button type="button" class="btn" (click)="store.send({ type: 'reset' })">
              Zurück in den Warteraum
            </button>
          </div>
        }
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostPanel {
  protected readonly store = inject(RoomStore);

  /** Why the game cannot start yet. */
  protected readonly problem = computed(() => {
    const kind = this.store.kind();
    const players = this.store.players().length;
    if (!kind) return '';
    if (players < kind.min) return `Ihr seid ${players}, nötig sind mindestens ${kind.min}.`;
    if (players > kind.max) return `Ihr seid ${players}, möglich sind höchstens ${kind.max}.`;
    return '';
  });

  /** Everybody waits for these people, but they are gone. */
  protected readonly absent = computed(() => {
    const waiting = new Set(this.store.state()?.waiting);
    return this.store.players().filter((p) => waiting.has(p.id) && !p.online);
  });

  protected again(): void {
    this.store.send({ type: 'reset' });
    this.store.send({ type: 'start' });
  }
}
