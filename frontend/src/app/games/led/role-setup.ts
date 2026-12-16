import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { RoleSet } from './protocol';
import { suggestRoles } from './suggest';

/** Where the leaders pick the roles, deal them and start the game. */
@Component({
  selector: 'app-role-setup',
  template: `
    @if (led.set(); as set) {
      <section class="panel" aria-labelledby="roles-title">
        <h2 id="roles-title" class="panel-title">Rollen</h2>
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
            Für {{ players().length }} Personen hat dieses Set keinen Vorschlag.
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
            <div class="mt-1 grid grid-cols-2 gap-x-3">
              @for (role of group.roles; track role.id) {
                <label class="flex min-h-8 items-center gap-2" [title]="role.ability">
                  <input
                    type="checkbox"
                    class="accent-lamp size-4 shrink-0"
                    [checked]="chosen().has(role.id)"
                    (change)="toggle(role.id)"
                  />
                  <span class="min-w-0 truncate">{{ role.name }}</span>
                </label>
              }
            </div>
          </fieldset>
        }
        <div class="mt-4 grid grid-cols-2 gap-2">
          <button type="button" class="btn" [disabled]="!canDeal()" (click)="deal()">
            {{ dealt() ? 'Neu verteilen' : 'Verteilen' }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="!dealt()"
            (click)="store.send({ type: 'start' })"
          >
            Partie beginnen
          </button>
        </div>
        <p class="text-muted mt-2 text-sm text-pretty">
          {{ chosen().size }} Rollen für {{ players().length }} Personen gewählt. Nach dem Verteilen
          kannst du einzelne Rollen ändern, indem du jemanden im Kreis auswählst.
        </p>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleSetup {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  protected readonly players = this.led.players;
  /** Starts empty with every other set. */
  protected readonly chosen = linkedSignal<RoleSet | null, ReadonlySet<string>>({
    source: this.led.set,
    computation: () => new Set(),
  });
  protected readonly canDeal = computed(
    () => this.players().length > 0 && this.chosen().size === this.players().length,
  );
  protected readonly dealt = computed(
    () => this.players().length > 0 && this.players().every((p) => p.role),
  );
  private readonly split = computed(() => this.led.set()?.setup[this.players().length]);
  protected readonly hasSuggestion = computed(() => this.split() !== undefined);
  protected readonly groups = computed(() => {
    const set = this.led.set();
    return (set?.groups ?? []).map((group) => {
      const roles = set?.roles.filter((role) => role.group === group.id) ?? [];
      return {
        ...group,
        roles,
        count: roles.filter((role) => this.chosen().has(role.id)).length,
        wanted: this.split() && (this.split()?.[group.id] ?? 0),
      };
    });
  });

  protected toggle(id: string): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected suggest(set: RoleSet): void {
    this.chosen.set(new Set(suggestRoles(set, this.players().length)));
  }

  protected deal(): void {
    this.led.send({ type: 'deal', roles: [...this.chosen()] });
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
