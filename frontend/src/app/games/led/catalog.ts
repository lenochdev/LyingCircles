import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { errorText } from '../../core/core-text';
import { RoomStore } from '../../core/room-store';
import { request } from '../../core/sessions';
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
  private loading = false;

  constructor() {
    effect(() => {
      const set = this.led.set();
      const leads = this.store.isLeader();
      untracked(() => {
        if (set?.botc && leads) void this.load();
        else if (this.travellers().length || this.fabled().length) {
          this.travellers.set([]);
          this.fabled.set([]);
        }
      });
    });
  }

  private async load(): Promise<void> {
    if (this.loading || this.travellers().length) return;
    this.loading = true;
    try {
      const [travellers, fabled, loric] = await Promise.all(
        (['traveller', 'fabled', 'loric'] as const).map((team) => this.fetch(team)),
      );
      if (this.led.set()?.botc && this.store.isLeader()) {
        this.travellers.set(travellers);
        this.fabled.set([...fabled, ...loric]);
      }
    } catch (error) {
      this.store.showError(errorText(error));
    } finally {
      this.loading = false;
    }
  }

  private async fetch(team: Team): Promise<Role[]> {
    const query = new URLSearchParams({ team });
    return (await request<{ roles: Role[] | null }>(`/api/botc/catalog?${query}`)).roles ?? [];
  }
}
