import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Led } from './led';
import { Side } from './protocol';
import { RoleOptions } from './role-options';

/** The own role. */
@Component({
  selector: 'app-role-card',
  imports: [RoleOptions, SecretCard],
  template: `
    @if (role() || led.running()) {
      <app-secret-card title="Deine Rolle">
        @if (role(); as role) {
          <p class="mt-1 text-2xl font-bold">{{ role.name }}</p>
          <p [class.text-evil]="side() === 'evil'" [class.text-good]="side() === 'good'">
            {{ group() }}, {{ led.sideName(side()) || 'Seite unbekannt' }}
          </p>
          <p class="mt-2 text-pretty">{{ role.ability }}</p>
        } @else if (led.sideName(side()); as name) {
          <p class="mt-1 text-pretty">Du gehörst zu: {{ name }}. Deine Rolle kennst du nicht.</p>
        } @else {
          <p class="text-muted mt-1">Keine Rolle eingetragen.</p>
        }
        @if (allies(); as allies) {
          <p class="mt-2 text-pretty">Außer dir gehören dazu: {{ allies }}</p>
        }
        @if (led.running()) {
          <details class="mt-3">
            <summary class="text-muted text-sm">Rolle ändern</summary>
            <select
              appRoleOptions
              class="field mt-2"
              aria-label="Deine Rolle"
              [chosen]="role()?.id"
              (change)="changeRole($event)"
            >
              <option value="" [selected]="!role()">Keine</option>
            </select>
            @if (role()) {
              <select class="field mt-2" aria-label="Deine Seite" (change)="changeSide($event)">
                @if (!side()) {
                  <option value="" selected disabled>Seite unbekannt</option>
                }
                @for (option of sides; track option) {
                  <option [value]="option" [selected]="option === side()">
                    {{ led.sideName(option) }}
                  </option>
                }
              </select>
            }
            <p class="text-muted mt-2 text-sm text-pretty">
              Das ist nur deine Notiz. Die Spielleitung und die anderen sehen sie nicht.
            </p>
          </details>
        }
      </app-secret-card>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleCard {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  protected readonly sides: Side[] = ['good', 'evil'];
  protected readonly role = computed(() => this.led.role(this.led.state()?.role));
  protected readonly allies = computed(() =>
    this.led
      .state()
      ?.allies?.map((id) => this.store.name(id))
      .join(', '),
  );
  /** Not always that of the role, and some people have to find out. */
  protected readonly side = computed(() => this.led.state()?.side);
  protected readonly group = computed(
    () => this.led.set()?.groups.find((g) => g.id === this.role()?.group)?.name,
  );

  protected changeRole(event: Event): void {
    this.led.send({ type: 'setOwnRole', role: (event.target as HTMLSelectElement).value });
  }

  protected changeSide(event: Event): void {
    const side = (event.target as HTMLSelectElement).value as Side;
    this.led.send({ type: 'setOwnRole', role: this.role()?.id ?? '', side });
  }
}
