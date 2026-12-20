import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Carriages } from './carriages';

/** What you can do with somebody in your carriage, and what they propose. */
@Component({
  selector: 'app-person-panel',
  imports: [TranslatePipe],
  template: `
    @if (offers().length) {
      <section class="panel" aria-labelledby="offers-title">
        <h2 id="offers-title" class="panel-title">
          {{ 'games.carriages.personPanel.offers' | translate }}
        </h2>
        @if (store.covered()) {
          <p class="text-muted text-sm text-pretty">
            {{ 'games.carriages.personPanel.covered' | translate }}
          </p>
        } @else {
          <ul class="space-y-2">
            @for (offer of offers(); track offer.id) {
              <li class="flex items-center gap-2">
                <span class="min-w-0 flex-1 text-pretty">{{
                  'games.carriages.personPanel.wants'
                    | translate: { name: offer.name, trade: offer.full ? 'cards' : 'teams' }
                }}</span>
                <button
                  type="button"
                  class="btn btn-primary"
                  [attr.aria-label]="
                    'games.carriages.personPanel.acceptLabel' | translate: { name: offer.name }
                  "
                  (click)="trade(offer.id, offer.full, true)"
                >
                  {{ 'games.carriages.personPanel.accept' | translate }}
                </button>
              </li>
            }
          </ul>
        }
      </section>
    }
    <section class="panel" aria-labelledby="person-title">
      @if (person(); as person) {
        <h2 id="person-title" class="panel-title">{{ person.name }}</h2>
        @if (game.state()?.phase === 'talk') {
          <button type="button" class="btn w-full" (click)="vote(person.id)">
            {{
              (person.votedFor
                ? 'games.carriages.personPanel.unvote'
                : 'games.carriages.personPanel.vote'
              ) | translate
            }}
          </button>
          <p class="text-muted mt-1 text-sm">{{ person.supporters }}</p>
        }
        @if (person.near) {
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button type="button" class="btn" (click)="show(person.id, false)">
              {{ 'games.carriages.personPanel.showTeam' | translate }}
            </button>
            <button type="button" class="btn" (click)="show(person.id, true)">
              {{ 'games.carriages.personPanel.showCard' | translate }}
            </button>
            <!-- Whether you offered a trade is covered with your card. -->
            @if (!store.covered()) {
              @if (person.offered === undefined) {
                <button type="button" class="btn" (click)="trade(person.id, false, true)">
                  {{ 'games.carriages.personPanel.tradeTeams' | translate }}
                </button>
                <button type="button" class="btn" (click)="trade(person.id, true, true)">
                  {{ 'games.carriages.personPanel.tradeCards' | translate }}
                </button>
              } @else {
                <button
                  type="button"
                  class="btn col-span-2"
                  (click)="trade(person.id, person.offered, false)"
                >
                  {{ 'games.carriages.personPanel.withdraw' | translate }}
                </button>
              }
            }
          </div>
          <p class="text-muted mt-2 text-sm text-pretty">
            {{
              (store.covered()
                ? 'games.carriages.personPanel.coveredTrade'
                : 'games.carriages.personPanel.howShowing'
              ) | translate
            }}
          </p>
        } @else if (person.id !== game.me()) {
          <p class="text-muted mt-3 text-sm text-pretty">
            {{ 'games.carriages.personPanel.sameRoom' | translate }}
          </p>
        }
      } @else {
        <h2 id="person-title" class="panel-title">
          {{ 'games.carriages.personPanel.fellows' | translate }}
        </h2>
        <p class="text-muted text-pretty">{{ 'games.carriages.personPanel.pick' | translate }}</p>
      }
    </section>
  `,
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonPanel {
  protected readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  readonly selected = input.required<string | null>();

  private readonly i18n = inject(I18n);
  protected readonly person = computed(() => {
    const person = this.store.person(this.selected() ?? undefined);
    const state = this.game.state();
    if (!person || !this.game.isHere(person.id)) return undefined;
    const votes = Object.entries(state?.votes ?? {});
    const supporters = votes.filter(([, choice]) => choice === person.id);
    return {
      id: person.id,
      name:
        person.id === this.game.me() ? this.i18n.t('games.carriages.personPanel.you') : person.name,
      near: person.id !== this.game.me() && person.space === this.store.state()?.you.space,
      votedFor: state?.votes?.[this.game.me()] === person.id,
      supporters: supporters.length
        ? this.i18n.t('games.carriages.personPanel.supporters', {
            names: supporters.map(([id]) => this.store.name(id)).join(', '),
          })
        : this.i18n.t('games.carriages.personPanel.nobody'),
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
