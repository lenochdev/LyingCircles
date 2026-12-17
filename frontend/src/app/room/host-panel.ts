import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../core/room-store';

/** Starts and ends games that the server leads. Goes in the foot of the settings. */
@Component({
  selector: 'app-host-panel',
  template: `
    @switch (store.state()?.stage) {
      @case ('lobby') {
        <p class="text-muted mb-2 text-sm text-pretty empty:hidden">{{ problem() }}</p>
        <button
          type="button"
          class="btn btn-primary w-full"
          popovertarget="settings"
          popovertargetaction="hide"
          [disabled]="!!problem()"
          (click)="store.send({ type: 'start' })"
        >
          Partie beginnen
        </button>
      }
      @case ('running') {
        <details>
          <summary class="text-muted">Partie abbrechen</summary>
          <p class="text-muted my-2 text-sm text-pretty">
            Alle kommen zurück in den Warteraum, niemand gewinnt.
          </p>
          <button type="button" class="btn w-full" (click)="store.send({ type: 'reset' })">
            Jetzt abbrechen
          </button>
        </details>
      }
      @case ('ended') {
        <div class="flex flex-col gap-2">
          <button
            type="button"
            class="btn btn-primary"
            popovertarget="settings"
            popovertargetaction="hide"
            (click)="again()"
          >
            Noch eine Partie
          </button>
          <button type="button" class="btn" (click)="store.send({ type: 'reset' })">
            Zurück in den Warteraum
          </button>
        </div>
      }
    }
  `,
  host: { class: 'block' },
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

  protected again(): void {
    this.store.send({ type: 'reset' });
    this.store.send({ type: 'start' });
  }
}
