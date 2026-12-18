import { Injectable, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { CouncilCommand, CouncilState, Decree, Faction, Role } from './protocol';

/** What the views of this game share. */
@Injectable()
export class Council {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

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

  /** The name of a role in the language of the page. */
  roleName(role: Role): string {
    return this.i18n.t(`games.council.council.roles.${role}`);
  }

  /** The name of a faction in the language of the page. */
  factionName(faction: Faction): string {
    return this.i18n.t(`games.council.council.factions.${faction}`);
  }

  /** The name of a decree in the language of the page. */
  decreeName(decree: Decree): string {
    return this.i18n.t(`games.council.council.decrees.${decree}`);
  }
}
