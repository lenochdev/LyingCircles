import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideDrama, LucideMinus, LucidePlus } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Menu } from '../../room/menu';
import { Led } from './led';
import { RoleSet } from './protocol';
import { RoleChoice } from './role-choice';
import { suggestRoles } from './suggest';

/**
 * The menu where the leaders pick the roles for the next game, deal them out to the
 * seats at random and hand them out, which the start needs. To change who has which
 * role afterwards, they switch on a modifier that everybody sees.
 */
@Component({
  selector: 'app-role-setup',
  imports: [LocalPipe, LucideMinus, LucidePlus, Menu, TranslatePipe],
  template: `
    <app-menu name="roles" [label]="'games.led.roleSetup.label' | translate" [icon]="icon">
      @if (led.set(); as set) {
        <div class="panel">
          <p class="mb-3">
            {{ set.name | local }}
            <label class="text-lamp ml-2 cursor-pointer underline focus-within:outline-2">
              {{ 'games.led.roleSetup.load' | translate }}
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
            {{ 'games.led.roleSetup.random' | translate }}
          </button>
          @if (!hasSuggestion()) {
            <p class="text-muted mt-2 text-sm">
              {{ 'games.led.roleSetup.noSuggestion' | translate: { n: residents() } }}
            </p>
          }
          @for (group of groups(); track group.id) {
            <fieldset class="mt-4">
              <legend
                class="font-semibold"
                [class.text-evil]="group.side === 'evil'"
                [class.text-good]="group.side === 'good'"
              >
                {{ group.name | local }}:
                {{
                  group.wanted === undefined
                    ? group.count
                    : ('games.led.roleSetup.of'
                      | translate: { count: group.count, wanted: group.wanted })
                }}
              </legend>
              @for (role of group.common; track role.id) {
                <div class="mt-1 flex items-center gap-1">
                  <span class="min-w-0 flex-1 truncate" [title]="role.ability | local">{{
                    role.name | local
                  }}</span>
                  <button
                    type="button"
                    class="btn btn-quiet"
                    [disabled]="!chosen().get(role.id)"
                    [attr.aria-label]="
                      'games.led.roleSetup.fewer' | translate: { role: i18n.local(role.name) }
                    "
                    (click)="roles.change(role, -1)"
                  >
                    <svg lucideMinus size="20"></svg>
                  </button>
                  <output class="w-6 text-center" [attr.aria-label]="role.name | local">{{
                    chosen().get(role.id) ?? 0
                  }}</output>
                  <button
                    type="button"
                    class="btn btn-quiet"
                    [disabled]="(chosen().get(role.id) ?? 0) >= (role.max ?? 1)"
                    [attr.aria-label]="
                      'games.led.roleSetup.more' | translate: { role: i18n.local(role.name) }
                    "
                    (click)="roles.change(role, 1)"
                  >
                    <svg lucidePlus size="20"></svg>
                  </button>
                </div>
              }
              <div class="mt-1 grid grid-cols-2 gap-x-3">
                @for (role of group.single; track role.id) {
                  <label class="flex min-h-8 items-center gap-2" [title]="role.ability | local">
                    <input
                      type="checkbox"
                      class="accent-lamp size-4 shrink-0"
                      [checked]="chosen().has(role.id)"
                      (change)="roles.change(role, chosen().has(role.id) ? -1 : 1)"
                    />
                    <span class="min-w-0 truncate">{{ role.name | local }}</span>
                  </label>
                }
              </div>
            </fieldset>
          }
          <p class="text-muted mt-3 text-sm text-pretty">
            {{ 'games.led.roleSetup.after' | translate }}
          </p>
          <label class="mt-3 flex items-start gap-2">
            <input
              type="checkbox"
              class="accent-lamp mt-1 size-4 shrink-0"
              [checked]="led.byHand()"
              [disabled]="led.byHand() && changed()"
              (change)="led.send({ type: 'setModifier', modifier: 'byHand', on: !led.byHand() })"
            />
            <span>
              <span class="font-medium">{{ 'games.led.roleSetup.byHand' | translate }}</span>
              <span class="text-muted block text-sm text-pretty">
                {{
                  (led.byHand() && changed()
                    ? 'games.led.modifiers.changed'
                    : 'games.led.roleSetup.byHandAbout'
                  ) | translate
                }}
              </span>
            </span>
          </label>
        </div>
      }
      <div foot>
        <p class="text-muted mb-2 text-sm">
          {{
            'games.led.roleSetup.chosen'
              | translate: { roles: roles.total(), people: players().length }
          }}
        </p>
        <button
          type="button"
          class="btn w-full"
          [class.btn-primary]="!roles.dealt()"
          [disabled]="!roles.canDeal()"
          (click)="roles.deal()"
        >
          {{
            (roles.dealt() ? 'games.led.roleSetup.again' : 'games.led.roleSetup.draw') | translate
          }}
        </button>
        @if (roles.dealt()) {
          <button
            type="button"
            class="btn mt-2 w-full"
            [class.btn-primary]="!handed() || behind()"
            (click)="led.send({ type: 'handOut' })"
          >
            {{
              (handed() ? 'games.led.roleSetup.handAgain' : 'games.led.roleSetup.handOut')
                | translate
            }}
          </button>
          @if (behind(); as names) {
            <p class="text-lamp mt-2 text-sm text-pretty">
              {{ 'games.led.roleSetup.behind' | translate: { names } }}
            </p>
          } @else if (handed()) {
            <p class="text-muted mt-2 text-sm text-pretty">
              {{ 'games.led.roleSetup.handed' | translate }}
            </p>
          }
        }
      </div>
    </app-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleSetup {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  protected readonly roles = inject(RoleChoice);
  protected readonly i18n = inject(I18n);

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
  private readonly split = computed(() => this.led.set()?.setup?.[this.residents()]);
  /** Whether a role was changed by hand since the roles were dealt. */
  protected readonly changed = computed(() => !!this.led.state()?.changedByHand);
  /** Whether the roles were handed out before the start. */
  protected readonly handed = computed(() => this.players().some((p) => p.handed));
  /**
   * Who does not see what is set for them now, after the roles were handed out:
   * changed since, unless hidden anyway, or not handed out at all.
   */
  protected readonly behind = computed(() =>
    this.handed()
      ? this.players()
          .filter((p) => p.role && (!p.handed || (!p.hideRole && p.given !== (p.shown || p.role))))
          .map((p) => p.name)
          .join(', ')
      : '',
  );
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
    if (file.size > 200_000) return this.store.showError({ key: 'games.led.roleSetup.tooLarge' });
    try {
      // The server validates the content and reports what is wrong with it.
      const set = JSON.parse(await file.text()) as RoleSet;
      this.led.send({ type: 'setRoleset', set });
    } catch {
      this.store.showError({ key: 'games.led.roleSetup.noJson' });
    }
  }
}
