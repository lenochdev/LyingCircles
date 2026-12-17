import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideDrama, LucideMinus, LucidePlus } from '@lucide/angular';
import { RoomStore } from '../../core/room-store';
import { Menu } from '../../room/menu';
import { Led } from './led';
import { RoleSet } from './protocol';
import { RoleChoice } from './role-choice';
import { suggestRoles } from './suggest';

/** The menu where the leaders pick the roles for the next game and deal them. */
@Component({
  selector: 'app-role-setup',
  imports: [LucideMinus, LucidePlus, Menu],
  template: `
    <app-menu name="roles" label="Rollen auswählen" [icon]="icon">
      @if (led.set(); as set) {
        <div class="panel">
          <p class="mb-3">
            {{ set.name }}
            <label class="text-lamp ml-2 cursor-pointer underline focus-within:outline-2">
              Anderes Set laden
              <input
                type="file"
                accept="application/json,.json"
                class="sr-only"
                (change)="load($event)"
              />
            </label>
          </p>
          <button
            type="button"
            class="btn w-full"
            [disabled]="!hasSuggestion()"
            (click)="suggest(set)"
          >
            Zufällige Auswahl
          </button>
          @if (!hasSuggestion()) {
            <p class="text-muted mt-2 text-sm">
              Für {{ residents() }} Personen hat dieses Set keinen Vorschlag.
            </p>
          }
          @for (group of groups(); track group.id) {
            <fieldset class="mt-4">
              <legend
                class="font-semibold"
                [class.text-evil]="group.side === 'evil'"
                [class.text-good]="group.side === 'good'"
              >
                {{ group.name }}: {{ group.count
                }}{{ group.wanted === undefined ? '' : ' von ' + group.wanted }}
              </legend>
              @for (role of group.common; track role.id) {
                <div class="mt-1 flex items-center gap-1">
                  <span class="min-w-0 flex-1 truncate" [title]="role.ability">{{
                    role.name
                  }}</span>
                  <button
                    type="button"
                    class="btn btn-quiet"
                    [disabled]="!chosen().get(role.id)"
                    [attr.aria-label]="role.name + ' weniger'"
                    (click)="roles.change(role, -1)"
                  >
                    <svg lucideMinus size="20"></svg>
                  </button>
                  <output class="w-6 text-center" [attr.aria-label]="role.name">{{
                    chosen().get(role.id) ?? 0
                  }}</output>
                  <button
                    type="button"
                    class="btn btn-quiet"
                    [disabled]="(chosen().get(role.id) ?? 0) >= (role.max ?? 1)"
                    [attr.aria-label]="role.name + ' mehr'"
                    (click)="roles.change(role, 1)"
                  >
                    <svg lucidePlus size="20"></svg>
                  </button>
                </div>
              }
              <div class="mt-1 grid grid-cols-2 gap-x-3">
                @for (role of group.single; track role.id) {
                  <label class="flex min-h-8 items-center gap-2" [title]="role.ability">
                    <input
                      type="checkbox"
                      class="accent-lamp size-4 shrink-0"
                      [checked]="chosen().has(role.id)"
                      (change)="roles.change(role, chosen().has(role.id) ? -1 : 1)"
                    />
                    <span class="min-w-0 truncate">{{ role.name }}</span>
                  </label>
                }
              </div>
            </fieldset>
          }
          <p class="text-muted mt-3 text-sm text-pretty">
            Nach dem Auslosen kannst du einzelne Rollen ändern, indem du jemanden im Kreis
            auswählst. Verteilt werden sie erst mit „Partie beginnen“ in den Einstellungen. Was du
            danach änderst, bleibt bei der Spielleitung.
          </p>
        </div>
      }
      <div foot>
        <p class="text-muted mb-2 text-sm">
          {{ roles.total() }} Rollen für {{ players().length }} Personen gewählt.
        </p>
        <button
          type="button"
          class="btn w-full"
          [class.btn-primary]="!roles.dealt()"
          [disabled]="!roles.canDeal()"
          (click)="roles.deal()"
        >
          {{ roles.dealt() ? 'Neu auslosen' : 'Auslosen' }}
        </button>
      </div>
    </app-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleSetup {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  protected readonly roles = inject(RoleChoice);

  protected readonly icon = LucideDrama;
  protected readonly players = this.led.players;
  protected readonly chosen = this.roles.chosen;
  /** Those on a journey come on top of what the set suggests. */
  private readonly travellers = computed(() =>
    [...this.chosen()].filter(([id]) => this.led.roleKind(id) === 'traveller'),
  );
  protected readonly residents = computed(
    () => this.players().length - this.travellers().reduce((sum, [, count]) => sum + count, 0),
  );
  private readonly split = computed(() => this.led.set()?.setup[this.residents()]);
  protected readonly hasSuggestion = computed(() => this.split() !== undefined);
  protected readonly groups = computed(() =>
    this.led.playable().map((group) => ({
      ...group,
      common: group.roles.filter((role) => (role.max ?? 1) > 1),
      single: group.roles.filter((role) => (role.max ?? 1) === 1),
      count: group.roles.reduce((sum, role) => sum + (this.chosen().get(role.id) ?? 0), 0),
      wanted: group.kind ? undefined : this.split() && (this.split()?.[group.id] ?? 0),
    })),
  );

  protected suggest(set: RoleSet): void {
    const chosen = new Map(this.travellers());
    for (const id of suggestRoles(set, this.residents())) {
      chosen.set(id, (chosen.get(id) ?? 0) + 1);
    }
    this.chosen.set(chosen);
  }

  protected async load(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];
    field.value = '';
    if (!file) return;
    if (file.size > 200_000) return this.store.showError('Die Datei ist zu groß.');
    try {
      // The server validates the content and reports what is wrong with it.
      const set = JSON.parse(await file.text()) as RoleSet;
      this.led.send({ type: 'setRoleset', set });
    } catch {
      this.store.showError('Die Datei enthält kein gültiges JSON.');
    }
  }
}
