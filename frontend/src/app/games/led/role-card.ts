import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';

/** The own role. It can be covered, e.g. while sharing the screen. */
@Component({
  selector: 'app-role-card',
  template: `
    @if (role(); as role) {
      <section class="panel" aria-labelledby="role-title">
        <div class="flex items-center justify-between">
          <h2 id="role-title" class="text-lg font-semibold">Deine Rolle</h2>
          <button
            type="button"
            class="btn btn-quiet text-sm"
            [attr.aria-expanded]="open()"
            (click)="toggle()"
          >
            {{ open() ? 'Verdecken' : 'Aufdecken' }}
          </button>
        </div>
        @if (open()) {
          <p class="mt-1 text-2xl font-bold">{{ role.name }}</p>
          <p [class.text-evil]="evil()" [class.text-good]="!evil()">{{ side() }}</p>
          <p class="mt-2 text-pretty">{{ role.ability }}</p>
          @if (allies(); as allies) {
            <p class="mt-2 text-pretty">Außer dir gehören dazu: {{ allies }}</p>
          }
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleCard {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);

  protected readonly open = signal(true);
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

  protected toggle(): void {
    this.open.update((open) => !open);
  }
}
