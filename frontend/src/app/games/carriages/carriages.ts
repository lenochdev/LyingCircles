import { Injectable, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Card, CarriageId, CarriagesCommand, CarriagesState, Team } from './protocol';

const TEAMS: Record<Team, string> = {
  escort: 'Geleit',
  sparks: 'Funken',
  nobody: 'Blinder Passagier',
};

/** What the views of this game share. */
@Injectable()
export class Carriages {
  private readonly store = inject(RoomStore);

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
    return this.state()?.cars?.[id] === this.car();
  }

  send(command: CarriagesCommand): void {
    this.store.play(command);
  }

  /** What is written on a card, as far as it is known. */
  cardName(card: Card): string {
    switch (card.role) {
      case 'courier':
        return 'Kurierin';
      case 'igniter':
        return 'Zündler';
    }
    return TEAMS[card.team];
  }
}
