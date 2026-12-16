import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Led } from './led';

/** The own role. */
@Component({
  selector: 'app-role-card',
  imports: [SecretCard],
  template: `
    @if (role() || led.running()) {
      <app-secret-card title="Deine Rolle">
        @if (role(); as role) {
          <p class="mt-1 text-2xl font-bold">{{ role.name }}</p>
          <p [class.text-evil]="evil()" [class.text-good]="!evil()">{{ side() }}</p>
          <p class="mt-2 text-pretty">{{ role.ability }}</p>
        } @else {
          <p class="text-muted mt-1">Keine Rolle eingetragen.</p>
        }
        @if (allies(); as allies) {
          <p class="mt-2 text-pretty">Außer dir gehören dazu: {{ allies }}</p>
        }
        @if (led.running()) {
          <details class="mt-3">
            <summary class="text-muted text-sm">Rolle ändern</summary>
            <select class="field mt-2" aria-label="Deine Rolle" (change)="change($event)">
              <option value="" [selected]="!role()">Keine</option>
              @for (group of groups(); track group.id) {
                <optgroup [label]="group.name">
                  @for (option of group.roles; track option.id) {
                    <option [value]="option.id" [selected]="option.id === role()?.id">
                      {{ option.name }}
                    </option>
                  }
                </optgroup>
              }
            </select>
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

  protected readonly groups = computed(() => this.led.groups().filter((g) => g.kind !== 'fabled'));
  protected readonly role = computed(() => this.led.role(this.led.state()?.role));
  protected readonly allies = computed(() =>
    this.led
      .state()
      ?.allies?.map((id) => this.store.name(id))
      .join(', '),
  );
  protected readonly evil = computed(() => {
    const role = this.role();
    return role !== undefined && this.led.isEvil(role);
  });
  protected readonly side = computed(() => {
    const set = this.led.set();
    const group = set?.groups.find((g) => g.id === this.role()?.group)?.name;
    return `${group}, ${set?.sides[this.evil() ? 'evil' : 'good']}`;
  });

  protected change(event: Event): void {
    this.led.send({ type: 'setOwnRole', role: (event.target as HTMLSelectElement).value });
  }
}
