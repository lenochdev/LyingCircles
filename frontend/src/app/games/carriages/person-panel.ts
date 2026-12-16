import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Carriages } from './carriages';

/** What you can do with somebody in your carriage, and what they propose. */
@Component({
  selector: 'app-person-panel',
  template: `
    @if (offers().length) {
      <section class="panel" aria-labelledby="offers-title">
        <h2 id="offers-title" class="panel-title">Angebote</h2>
        <ul class="space-y-2">
          @for (offer of offers(); track offer.id) {
            <li class="flex items-center gap-2">
              <span class="min-w-0 flex-1 text-pretty">
                {{ offer.name }} möchte {{ offer.full ? 'Karten' : 'Teams' }} tauschen.
              </span>
              <button
                type="button"
                class="btn btn-primary"
                [attr.aria-label]="'Tausch mit ' + offer.name + ' annehmen'"
                (click)="trade(offer.id, offer.full, true)"
              >
                Annehmen
              </button>
            </li>
          }
        </ul>
      </section>
    }
    <section class="panel" aria-labelledby="person-title">
      @if (person(); as person) {
        <h2 id="person-title" class="panel-title">{{ person.name }}</h2>
        @if (game.state()?.phase === 'talk') {
          <button type="button" class="btn w-full" (click)="vote(person.id)">
            {{ person.votedFor ? 'Stimme zurückziehen' : 'Als Waggonleitung wählen' }}
          </button>
          <p class="text-muted mt-1 text-sm">{{ person.supporters }}</p>
        }
        @if (person.near) {
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button type="button" class="btn" (click)="show(person.id, false)">Team zeigen</button>
            <button type="button" class="btn" (click)="show(person.id, true)">Karte zeigen</button>
            @if (person.offered === undefined) {
              <button type="button" class="btn" (click)="trade(person.id, false, true)">
                Teams tauschen
              </button>
              <button type="button" class="btn" (click)="trade(person.id, true, true)">
                Karten tauschen
              </button>
            } @else {
              <button
                type="button"
                class="btn col-span-2"
                (click)="trade(person.id, person.offered, false)"
              >
                Angebot zurückziehen
              </button>
            }
          </div>
          <p class="text-muted mt-2 text-sm text-pretty">
            Zeigen wirkt sofort. Beim Tauschen seht ihr die Karten erst, wenn beide zustimmen.
          </p>
        } @else {
          <p class="text-muted mt-3 text-sm text-pretty">
            Um Karten zu zeigen, müsst ihr im selben Raum sein.
          </p>
        }
      } @else {
        <h2 id="person-title" class="panel-title">Mitreisende</h2>
        <p class="text-muted text-pretty">
          Wähle im Kreis jemanden aus deinem Waggon, um Karten zu zeigen oder die Leitung zu wählen.
        </p>
      }
    </section>
  `,
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonPanel {
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  readonly selected = input.required<string | null>();

  protected readonly person = computed(() => {
    const person = this.store.person(this.selected() ?? undefined);
    const state = this.game.state();
    if (!person || !this.game.isHere(person.id)) return undefined;
    const votes = Object.entries(state?.votes ?? {});
    const supporters = votes.filter(([, choice]) => choice === person.id);
    return {
      id: person.id,
      name: person.id === this.game.me() ? 'Du' : person.name,
      near: person.id !== this.game.me() && person.space === this.store.state()?.you.space,
      votedFor: state?.votes?.[this.game.me()] === person.id,
      supporters: supporters.length
        ? `Dafür: ${supporters.map(([id]) => this.store.name(id)).join(', ')}`
        : 'Bisher hat niemand dafür gestimmt.',
      offered: state?.offered?.[person.id],
    };
  });

  protected readonly offers = computed(() =>
    Object.entries(this.game.state()?.offers ?? {}).map(([id, full]) => ({
      id,
      full,
      name: this.store.name(id),
    })),
  );

  protected vote(target: string): void {
    this.game.send({ type: 'vote', target: this.person()?.votedFor ? '' : target });
  }

  protected show(target: string, full: boolean): void {
    this.game.send({ type: 'show', target, full });
  }

  protected trade(target: string, full: boolean, on: boolean): void {
    this.game.send({ type: 'offer', target, full, on });
  }
}
