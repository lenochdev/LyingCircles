import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { errorText } from '../../core/core-text';
import { RoomStore } from '../../core/room-store';
import { request } from '../../core/sessions';
import { Role } from './protocol';

type Kind = 'traveller' | 'global';

/**
 * The travellers and global roles of the catalog of the server, which leaders
 * can bring into a game although its set does not name them. The catalog is
 * empty unless whoever runs the server loads one.
 */
@Injectable()
export class Catalog {
  private readonly store = inject(RoomStore);

  readonly travellers = signal<Role[]>([]);
  readonly globals = signal<Role[]>([]);
  private loading = false;
  private loaded = false;

  constructor() {
    effect(() => {
      const leads = this.store.isLeader();
      untracked(() => {
        if (leads) void this.load();
      });
    });
  }

  private async load(): Promise<void> {
    if (this.loading || this.loaded) return;
    this.loading = true;
    try {
      const [travellers, globals] = await Promise.all(
        (['traveller', 'global'] as const).map((kind) => this.fetch(kind)),
      );
      this.travellers.set(travellers);
      this.globals.set(globals);
      this.loaded = true;
    } catch (error) {
      this.store.showError(errorText(error));
    } finally {
      this.loading = false;
    }
  }

  private async fetch(kind: Kind): Promise<Role[]> {
    const query = new URLSearchParams({ kind });
    return (await request<{ roles: Role[] | null }>(`/api/catalog?${query}`)).roles ?? [];
  }
}
