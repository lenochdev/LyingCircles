import { Injectable, effect, inject, signal } from '@angular/core';
import { errorText } from '../../core/core-text';
import { RoomStore } from '../../core/room-store';
import { request, serverPath } from '../../core/sessions';
import { Led } from './led';
import { Role } from './protocol';

type Team = 'traveller' | 'fabled' | 'loric';

/** Roles that leaders can add to a script although it does not name them, in every language. */
@Injectable()
export class Catalog {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);

  readonly travellers = signal<Role[]>([]);
  readonly fabled = signal<Role[]>([]);

  constructor() {
    effect(() => {
      const set = this.led.set();
      if (set?.botc && this.store.isLeader()) void this.load();
    });
  }

  private async load(): Promise<void> {
    if (this.travellers().length) return;
    try {
      const [travellers, fabled, loric] = await Promise.all(
        (['traveller', 'fabled', 'loric'] as const).map((team) => this.fetch(team)),
      );
      this.travellers.set(travellers);
      this.fabled.set([...fabled, ...loric]);
    } catch (error) {
      this.store.showError(errorText(error));
    }
  }

  private async fetch(team: Team): Promise<Role[]> {
    const path = `${serverPath(this.store.room()?.server)}/api/botc/catalog`;
    const query = new URLSearchParams({ team });
    return (await request<{ roles: Role[] | null }>(`${path}?${query}`)).roles ?? [];
  }
}
