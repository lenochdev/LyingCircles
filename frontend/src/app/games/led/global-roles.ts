import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { TokenChange, TokenGrid } from '../../room/token-grid';
import { Catalog } from './catalog';
import { Led } from './led';

/**
 * Adds roles that belong to nobody and change the rules for everybody, by choosing
 * their tokens, and takes them away again. Everybody sees them with the modifiers.
 */
@Component({
  selector: 'app-global-roles',
  imports: [TokenGrid, TranslatePipe],
  template: `
    <h3 class="font-medium">{{ 'games.led.globals.title' | translate }}</h3>
    <p class="text-muted mt-1 text-sm text-pretty">{{ 'games.led.globals.about' | translate }}</p>
    <app-token-grid class="mt-3" [tokens]="tokens()" (changed)="toggle($event)" />
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GlobalRoles {
  protected readonly led = inject(Led);
  protected readonly i18n = inject(I18n);
  private readonly catalog = inject(Catalog);

  /** Those of the set and of the catalog, chosen if they are in play. */
  protected readonly tokens = computed(() => {
    const active = new Set(this.led.globals().map((role) => role.id));
    const own = this.led.groups().filter((group) => group.kind === 'global');
    // In the same place whether they are in play or not.
    const roles = [
      ...own.flatMap((group) => group.roles),
      ...this.catalog.globals(),
      ...this.led.globals(),
    ];
    return [...new Map(roles.map((role) => [role.id, role])).values()].map((role) => ({
      icon: role.icon,
      image: role.image?.[0],
      id: role.id,
      name: this.i18n.character(role.name),
      about: this.i18n.character(role.ability),
      count: active.has(role.id) ? 1 : 0,
    }));
  });

  /** Whether there are any to choose from: in the set or in the catalog of the server. */
  static offered(led: Led, catalog: Catalog): boolean {
    return (
      catalog.globals().length > 0 ||
      led.groups().some((group) => group.kind === 'global' && group.roles.length > 0)
    );
  }

  protected toggle({ id, by }: TokenChange): void {
    this.led.send({ type: by > 0 ? 'addGlobal' : 'removeGlobal', role: id });
  }
}
