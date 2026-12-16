import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Led } from './led';

/** The own role. */
@Component({
  selector: 'app-role-card',
  imports: [SecretCard],
  template: `
    @if (role(); as role) {
      <app-secret-card title="Deine Rolle">
        <p class="mt-1 text-2xl font-bold">{{ role.name }}</p>
        <p [class.text-evil]="evil()" [class.text-good]="!evil()">{{ side() }}</p>
        <p class="mt-2 text-pretty">{{ role.ability }}</p>
        @if (allies(); as allies) {
          <p class="mt-2 text-pretty">Außer dir gehören dazu: {{ allies }}</p>
        }
      </app-secret-card>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleCard {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);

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
}
