import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Led } from './led';

/** All roles that might be in the game, for everybody to look up. */
@Component({
  selector: 'app-role-book',
  template: `
    @if (led.set(); as set) {
      <details class="panel">
        <summary class="text-lg font-semibold">Alle Rollen: {{ set.name }}</summary>
        <p class="text-muted mt-3 text-pretty">{{ set.intro }}</p>
        @for (group of groups(); track group.id) {
          <h3
            class="mt-4 font-semibold"
            [class.text-evil]="group.side === 'evil'"
            [class.text-good]="group.side === 'good'"
          >
            {{ group.name }}
          </h3>
          <dl class="mt-1 space-y-2">
            @for (role of group.roles; track role.id) {
              <div>
                <dt class="font-medium">{{ role.name }}</dt>
                <dd class="text-muted text-sm text-pretty">{{ role.ability }}</dd>
              </div>
            }
          </dl>
        }
      </details>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleBook {
  protected readonly led = inject(Led);

  protected readonly groups = computed(() => {
    const set = this.led.set();
    return (set?.groups ?? []).map((group) => ({
      ...group,
      roles: set?.roles.filter((role) => role.group === group.id) ?? [],
    }));
  });
}
