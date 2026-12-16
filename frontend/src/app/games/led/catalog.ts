import { Injectable, effect, inject, signal } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { request, serverPath } from '../../core/sessions';
import { Led } from './led';
import { Role } from './protocol';

type Team = 'traveller' | 'fabled' | 'loric';

/** Roles that leaders can add to a script although it does not name them. */
@Injectable()
export class Catalog {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);

  readonly travellers = signal<Role[]>([]);
  readonly fabled = signal<Role[]>([]);

  constructor() {
    effect(() => {
      const set = this.led.set();
      if (set?.botc && this.store.isLeader()) void this.load(set.lang ?? 'de');
    });
  }

  private async load(lang: string): Promise<void> {
    if (this.travellers().length) return;
    try {
      const [travellers, fabled, loric] = await Promise.all(
        (['traveller', 'fabled', 'loric'] as const).map((team) => this.fetch(team, lang)),
      );
      this.travellers.set(travellers);
      this.fabled.set([...fabled, ...loric]);
    } catch (error) {
      this.store.showError((error as Error).message);
    }
  }

  private async fetch(team: Team, lang: string): Promise<Role[]> {
    const path = `${serverPath(this.store.room()?.server)}/api/botc/catalog`;
    const query = new URLSearchParams({ team, lang });
    return (await request<{ roles: Role[] | null }>(`${path}?${query}`)).roles ?? [];
  }
}
