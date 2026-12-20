import { Injectable, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Card, CarriageId, CarriagesCommand, CarriagesState, Team } from './protocol';

/** What the views of this game share. */
@Injectable()
export class Carriages {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  readonly state = computed(() => this.store.game<CarriagesState>('carriages'));
  readonly me = computed(() => this.store.state()?.you.id ?? '');
  readonly car = computed<CarriageId | undefined>(() => this.state()?.cars?.[this.me()]);
  readonly leader = computed(() => {
    const car = this.car();
    return car && this.state()?.leaders?.[car];
  });
  readonly leads = computed(() => this.leader() === this.me());
  /** Everybody in your carriage but you. */
  readonly companions = computed(() =>
    this.store.players().filter((p) => p.id !== this.me() && this.isHere(p.id)),
  );

  isHere(id: string): boolean {
    const car = this.car();
    return !!car && this.state()?.cars?.[id] === car;
  }

  send(command: CarriagesCommand): void {
    this.store.play(command);
  }

  /** What is written on a card, as far as it is known, in the language of the page. */
  cardName(card: Card): string {
    switch (card.role) {
      case 'courier':
        return this.i18n.t('games.carriages.carriages.courier');
      case 'igniter':
        return this.i18n.t('games.carriages.carriages.igniter');
    }
    return this.teamName(card.team);
  }

  /** What you know of a card: what it says, or that you have only seen its team. */
  knownName(card: Card): string {
    const name = this.cardName(card);
    // The stowaway is the only one of their team, so the team tells everything.
    return card.role || card.team === 'nobody'
      ? name
      : this.i18n.t('games.carriages.carriages.teamOnly', { name });
  }

  /** The name of a team in the language of the page. */
  teamName(team: Team): string {
    return this.i18n.t(`games.carriages.carriages.teams.${team}`);
  }

  /** The name of a carriage in the language of the page. */
  carName(car: CarriageId): string {
    return this.i18n.t(`games.carriages.carriages.cars.${car}`);
  }
}
