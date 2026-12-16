import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SameView } from '../../room/same-view';
import { Led } from './led';
import { LedCommand } from './protocol';

/** The buttons that move the game forward. */
@Component({
  selector: 'app-controls',
  imports: [SameView],
  template: `
    @if (led.state(); as state) {
      <section class="panel" aria-labelledby="controls-title">
        <h2 id="controls-title" class="panel-title">Leitstand</h2>
        <div class="grid gap-2">
          @if (!state.phase) {
            <button type="button" class="btn btn-primary" (click)="store.send({ type: 'reset' })">
              Zurück in den Warteraum
            </button>
          } @else if (state.phase === 'night') {
            <button
              type="button"
              class="btn btn-primary"
              (click)="send({ type: 'nextPhase', from: 'night' })"
            >
              Morgen anbrechen lassen
            </button>
            <p class="text-muted text-sm text-pretty">
              Wen du nachts ausscheiden lässt, sehen die anderen erst am Morgen.
            </p>
          } @else if (led.vote() || led.poll()) {
            <button type="button" class="btn btn-primary" (click)="send({ type: 'closeVote' })">
              Auszählen
            </button>
            <button type="button" class="btn" (click)="send({ type: 'cancelVote' })">
              {{ led.poll() ? 'Wahl abbrechen' : 'Nominierung für ungültig erklären' }}
            </button>
          } @else {
            @if (state.candidate) {
              <button
                type="button"
                class="btn btn-primary"
                [disabled]="!led.player(state.candidate)?.alive"
                (click)="send({ type: 'banish' })"
              >
                {{ store.name(state.candidate) }} {{ led.set()?.words?.banish }}
              </button>
            }
            @if (state.rules.vote === 'ballot') {
              <button type="button" class="btn" (click)="send({ type: 'openPoll' })">
                {{ state.polls.length ? 'Noch einmal wählen lassen' : 'Wahl eröffnen' }}
              </button>
            } @else {
              <button
                type="button"
                class="btn"
                (click)="send({ type: 'openNominations', on: !state.nominationsOpen })"
              >
                {{ state.nominationsOpen ? 'Nominierungen schließen' : 'Nominierungen öffnen' }}
              </button>
            }
            <button type="button" class="btn" (click)="send({ type: 'gather' })">
              Alle zusammenrufen
            </button>
            <button type="button" class="btn" (click)="send({ type: 'nextPhase', from: 'day' })">
              Nacht beginnen
            </button>
          }
        </div>
        <app-same-view class="mt-3" />
        @if (state.phase && led.set(); as set) {
          <details class="mt-3">
            <summary class="text-muted">Partie beenden</summary>
            <div class="mt-2 grid grid-cols-2 gap-2">
              <button type="button" class="btn" (click)="send({ type: 'end', side: 'good' })">
                {{ set.sides.good }} gewinnt
              </button>
              <button type="button" class="btn" (click)="send({ type: 'end', side: 'evil' })">
                {{ set.sides.evil }} gewinnt
              </button>
            </div>
          </details>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Controls {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  protected send(command: LedCommand): void {
    this.led.send(command);
  }
}
