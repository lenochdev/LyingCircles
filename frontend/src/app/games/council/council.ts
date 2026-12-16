import { Injectable, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { CouncilCommand, CouncilState, Decree, Faction, Role } from './protocol';

export const ROLES: Record<Role, string> = {
  pilot: 'Lotsen',
  smuggler: 'Schmuggler',
  crow: 'Nebelkrähe',
};
export const FACTIONS: Record<Faction, string> = { pilots: 'Lotsen', smugglers: 'Schmuggler' };
export const DECREES: Record<Decree, string> = { light: 'Licht', fog: 'Nebel' };

/** What the views of this game share. */
@Injectable()
export class Council {
  private readonly store = inject(RoomStore);

  readonly state = computed(() => this.store.game<CouncilState>('council'));
  readonly me = computed(() => this.store.state()?.you.id ?? '');
  readonly isChair = computed(() => this.state()?.chair === this.me());
  readonly isOffice = computed(() => this.state()?.office === this.me());
  readonly inCouncil = computed(() => {
    const out = this.state()?.out ?? [];
    return this.store
      .players()
      .map((p) => p.id)
      .filter((id) => !out.includes(id));
  });

  send(command: CouncilCommand): void {
    this.store.play(command);
  }
}
