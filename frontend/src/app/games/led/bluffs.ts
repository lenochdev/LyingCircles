import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { Led } from './led';
import { RoleOptions } from './role-options';

/** Notes which roles nobody has, for those who need something to pretend. */
@Component({
  selector: 'app-bluffs',
  imports: [LocalPipe, RoleOptions, TranslatePipe],
  template: `
    <details>
      <summary class="font-medium">
        {{ 'games.led.bluffs.title' | translate }}
        @if (led.bluffs().length) {
          <span class="text-muted text-sm font-normal">{{ names() }}</span>
        }
      </summary>
      <p class="text-muted mt-2 text-sm text-pretty">{{ 'games.led.bluffs.about' | translate }}</p>
      <ul class="mt-2 flex flex-wrap gap-2 empty:hidden">
        @for (role of led.bluffs(); track role.id) {
          <li>
            <button
              type="button"
              class="btn min-h-8 py-1 text-sm"
              [attr.aria-label]="
                'games.led.bluffs.strike' | translate: { name: i18n.local(role.name) }
              "
              (click)="remove(role.id)"
            >
              {{ role.name | local }} <span aria-hidden="true">×</span>
            </button>
          </li>
        }
      </ul>
      <div class="mt-2 grid gap-2">
        <select
          appRoleOptions
          class="field"
          [attr.aria-label]="'games.led.bluffs.note' | translate"
          (change)="add($event)"
        >
          <option value="" selected>{{ 'games.led.bluffs.pick' | translate }}</option>
        </select>
        <button type="button" class="btn" [disabled]="free().length < 3" (click)="draw()">
          {{ 'games.led.bluffs.draw' | translate }}
        </button>
      </div>
    </details>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bluffs {
  protected readonly led = inject(Led);
  protected readonly i18n = inject(I18n);

  protected readonly names = computed(() =>
    this.led
      .bluffs()
      .map((role) => this.i18n.local(role.name))
      .join(', '),
  );
  private readonly ids = computed(() => this.led.bluffs().map((role) => role.id));
  /** Good roles nobody has or believes to have. */
  protected readonly free = computed(() => {
    const used = new Set(this.led.players().flatMap((p) => [p.role, p.shown]));
    return this.led
      .playable()
      .filter((group) => group.side === 'good' && !group.kind)
      .flatMap((group) => group.roles)
      .filter((role) => !used.has(role.id))
      .map((role) => role.id);
  });

  protected add(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const { value } = select;
    select.value = '';
    if (value) this.save([...this.ids(), value]);
  }

  protected remove(id: string): void {
    this.save(this.ids().filter((other) => other !== id));
  }

  protected draw(): void {
    const pool = [...this.free()];
    const pick = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    this.save([pick(), pick(), pick()]);
  }

  private save(roles: string[]): void {
    this.led.send({ type: 'setBluffs', roles });
  }
}
