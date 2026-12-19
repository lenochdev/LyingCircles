import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Catalog } from './catalog';
import { Led } from './led';
import { Player, Side } from './protocol';
import { RoleOptions } from './role-options';

/**
 * Gives a role to somebody who has joined during the game. They are told both
 * the role and the side at once, so it takes a form to choose them together.
 */
@Component({
  selector: 'app-newcomer',
  imports: [ReactiveFormsModule, RoleOptions, TranslatePipe],
  template: `
    <form class="grid grid-cols-2 gap-2" [formGroup]="form" (submit)="give($event)">
      <p class="text-muted col-span-2 text-sm text-pretty">
        {{ 'games.led.newcomer.joined' | translate: { name: person().name } }}
      </p>
      <label class="block text-sm">
        <span class="mb-1 block">{{ 'games.led.newcomer.role' | translate }}</span>
        <select appRoleOptions class="field" formControlName="role" [more]="more()">
          <option value="">{{ 'games.led.newcomer.pick' | translate }}</option>
        </select>
      </label>
      <label class="block text-sm">
        <span class="mb-1 block">{{ 'games.led.newcomer.side' | translate }}</span>
        <select class="field" formControlName="side">
          <option value="good">{{ led.sideName('good') }}</option>
          <option value="evil">{{ led.sideName('evil') }}</option>
        </select>
      </label>
      <label class="col-span-2 flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          class="accent-lamp mt-0.5 size-4 shrink-0"
          formControlName="traveller"
        />
        <span>{{ 'games.led.newcomer.traveller' | translate }}</span>
      </label>
      <button class="btn btn-primary col-span-2" [disabled]="!form.controls.role.value">
        {{ 'games.led.newcomer.give' | translate }}
      </button>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class Newcomer {
  protected readonly led = inject(Led);
  protected readonly catalog = inject(Catalog);

  readonly person = input.required<Player>();

  protected readonly more = computed(() => {
    const set = this.led.set();
    if (!set?.botc) return [];
    const present = new Set(set.roles.map((role) => role.id));
    return this.catalog.travellers().filter((role) => !present.has(role.id));
  });

  protected readonly form = new FormGroup({
    role: new FormControl('', { nonNullable: true }),
    side: new FormControl<Side>('good', { nonNullable: true }),
    traveller: new FormControl(true, { nonNullable: true }),
  });

  constructor() {
    let lastId: string | undefined;
    effect(() => {
      const id = this.person().id;
      if (lastId !== undefined && id !== lastId) {
        this.form.reset({ role: '', side: 'good', traveller: true });
      }
      lastId = id;
    });
  }

  protected give(event: Event): void {
    event.preventDefault();
    const { role, side, traveller } = this.form.getRawValue();
    if (!role) return;
    const target = this.person().id;
    // First, so that nobody gets to see the role of somebody who does not travel.
    this.led.send({ type: 'setVisibility', target, traveller });
    this.led.send({ type: 'assign', target, role, side });
  }
}
