import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SameView } from '../../room/same-view';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { LedCommand } from './protocol';
import { VoteControls } from './vote-controls';
import { lastBallot } from './votes';

/** The buttons that move the game forward. */
@Component({
  selector: 'app-controls',
  imports: [SameView, Toggle, VoteControls],
  template: `
    @if (led.state(); as state) {
      <section class="panel" aria-labelledby="controls-title">
        <h2 id="controls-title" class="panel-title">Leitstand</h2>
        @for (person of newcomers(); track person.id) {
          <p class="mb-3 flex items-center gap-2">
            <span class="min-w-0 flex-1 text-pretty">{{ person.name }} hat noch keine Rolle.</span>
            <button type="button" class="btn text-sm" (click)="picked.emit(person.id)">
              Rolle wählen
            </button>
          </p>
        }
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
            <app-vote-controls />
          } @else {
            @if (exile(); as person) {
              <button
                type="button"
                class="btn btn-primary"
                (click)="send({ type: 'exile', target: person.id })"
              >
                {{ person.name }} ins Exil schicken
              </button>
            }
            @if (condemned(); as person) {
              <button
                type="button"
                class="btn btn-primary"
                (click)="send({ type: 'execute', target: person.id })"
              >
                {{ person.name }} {{ led.set()?.words?.banish }}
              </button>
              @if (person.alive) {
                <button
                  type="button"
                  class="btn"
                  (click)="send({ type: 'execute', target: person.id, survives: true })"
                >
                  {{ person.name }} {{ led.set()?.words?.banish }}, aber im Spiel lassen
                </button>
              }
            }
            @if (state.rules.vote === 'ballot') {
              <button type="button" class="btn" (click)="send({ type: 'openPoll' })">
                {{ voted() ? 'Noch einmal wählen lassen' : 'Wahl eröffnen' }}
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
        @if (state.phase && hasTalks()) {
          <app-toggle
            class="mt-3"
            text="Alle bleiben zusammen"
            hint="Niemand kann in einen Nebenraum gehen oder ein Einzelgespräch beginnen."
            [on]="state.talksLocked"
            (toggled)="send({ type: 'setTalksLocked', on: $event })"
          />
        }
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

  /** The id of a person who needs the attention of the leaders. */
  readonly picked = output<string>();

  protected readonly newcomers = computed(() =>
    this.led.running() ? this.led.players().filter((person) => !person.role) : [],
  );
  /** Who is to be banished and was not yet. */
  protected readonly condemned = computed(() => {
    const state = this.led.state();
    const done = state?.executed?.includes(state.candidate ?? '');
    return done ? undefined : this.led.player(state?.candidate);
  });
  /** Whose exile was just decided. */
  protected readonly exile = computed(() => {
    const last = this.led.state()?.nominations.at(-1);
    if (!last?.exile || last.votes < last.needed) return undefined;
    const person = this.led.player(last.target);
    return person?.alive ? person : undefined;
  });
  protected readonly voted = computed(() => lastBallot(this.led.state()?.polls ?? []));
  protected readonly hasTalks = computed(
    () => this.led.state()?.rules.talks || this.store.state()?.comm.privateTalk !== 'off',
  );

  protected send(command: LedCommand): void {
    this.led.send(command);
  }
}
