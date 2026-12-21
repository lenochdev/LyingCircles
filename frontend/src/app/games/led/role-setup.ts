import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideDrama } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, CharacterPipe } from '../../core/i18n';
import { Menu } from '../../room/menu';
import { TokenChange, TokenGrid } from '../../room/token-grid';
import { Led } from './led';
import { RoleSet } from './protocol';
import { RoleChoice } from './role-choice';
import { suggestRoles } from './suggest';

/**
 * The menu where the leaders pick the roles for the next game, deal them out to the
 * seats at random and hand them out, which the start needs. To change who has which
 * role afterwards, they switch on a modifier in the house rules that everybody sees.
 */
@Component({
  selector: 'app-role-setup',
  imports: [CharacterPipe, Menu, TokenGrid, TranslatePipe],
  template: `
    <app-menu name="roles" [label]="'games.led.roleSetup.label' | translate" [icon]="icon">
      @if (led.set(); as set) {
        <div class="panel">
          <p class="mb-3">{{ set.name | character }}</p>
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
                {{ group.name | character }}:
                {{
                  group.wanted === undefined
                    ? group.count
                    : ('games.led.roleSetup.of'
                      | translate: { count: group.count, wanted: group.wanted })
                }}
              </legend>
              <app-token-grid class="mt-2" [tokens]="group.tokens" (changed)="change($event)" />
            </fieldset>
          }
          <p class="text-muted mt-3 text-sm text-pretty">
            {{ 'games.led.roleSetup.after' | translate }}
          </p>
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
  /** Whether the roles were handed out before the start. */
  protected readonly handed = computed(() => this.players().some((p) => p.handed));
  /**
   * Who does not see what is set for them now, after the roles were handed out:
   * changed since, unless hidden anyway, or not handed out at all.
   */
  protected readonly behind = computed(() =>
    this.handed()
      ? this.players()
          .filter((p) => p.role && (!p.handed || (!p.hideRole && p.given !== p.role)))
          .map((p) => p.name)
          .join(', ')
      : '',
  );
  protected readonly hasSuggestion = computed(() => this.split() !== undefined);
  /** With the modifier, any role can be given more often than its max. */
  private readonly extra = computed(() => this.led.modifiers().includes('repeatRoles'));
  protected readonly groups = computed(() =>
    this.led.playable().map((group) => ({
      ...group,
      tokens: group.roles.map((role) => ({
        ...this.led.look(role),
        id: role.id,
        name: this.i18n.character(role.name),
        tone: group.side,
        about: this.i18n.character(role.ability),
        count: this.chosen().get(role.id) ?? 0,
        max: role.max ?? 1,
        extra: this.extra(),
      })),
      count: group.roles.reduce((sum, role) => sum + (this.chosen().get(role.id) ?? 0), 0),
      wanted: group.kind ? undefined : this.split() && (this.split()?.[group.id] ?? 0),
    })),
  );

  protected change({ id, by }: TokenChange): void {
    const role = this.led.role(id);
    if (role) this.roles.change(role, by);
  }

  protected suggest(set: RoleSet): void {
    const chosen = new Map(this.travellers());
    for (const id of suggestRoles(set, this.residents())) {
      chosen.set(id, (chosen.get(id) ?? 0) + 1);
    }
    this.roles.set(chosen);
  }
}
