import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideDrama } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, CharacterPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Menu } from '../../room/menu';
import { RoleToken } from '../../room/role-token';
import { Led } from './led';
import { RoleChoice } from './role-choice';

/**
 * The roles the leaders pick for the next game, for the spectators to see while they
 * pick them, so that everybody who knows everything can talk about them. A menu in
 * the corner of the lobby; only the leaders change it, in the role setup.
 */
@Component({
  selector: 'app-chosen-roles',
  imports: [CharacterPipe, Menu, RoleToken, TranslatePipe],
  template: `
    @if (shown()) {
      <app-menu
        name="chosen-roles"
        [label]="'games.led.chosenRoles.label' | translate"
        [icon]="icon"
      >
        <div class="panel">
          @if (led.set(); as set) {
            <p class="mb-1">{{ set.name | character }}</p>
          }
          <p class="text-muted text-sm">
            {{
              'games.led.roleSetup.chosen'
                | translate: { roles: roles.total(), people: led.players().length }
            }}
          </p>
          @for (group of groups(); track group.id) {
            <section class="mt-4" [attr.aria-labelledby]="'chosen-' + group.id">
              <h3
                class="font-semibold"
                [id]="'chosen-' + group.id"
                [class.text-evil]="group.side === 'evil'"
                [class.text-good]="group.side === 'good'"
              >
                {{ group.name | character }}: {{ group.count }}
              </h3>
              <ul class="mt-2 grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-3">
                @for (token of group.tokens; track token.id) {
                  <li
                    class="relative"
                    [attr.aria-label]="
                      token.count > 1
                        ? ('room.tokenGrid.times'
                          | translate: { name: token.name, count: token.count })
                        : token.name
                    "
                  >
                    <app-role-token class="w-full" [token]="token" [title]="token.about" />
                    @if (token.count > 1) {
                      <span class="token-count" aria-hidden="true">{{ token.count }}</span>
                    }
                  </li>
                }
              </ul>
            </section>
          }
          <p class="text-muted mt-4 text-sm text-pretty">
            {{ 'games.led.chosenRoles.about' | translate }}
          </p>
        </div>
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChosenRoles {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);
  protected readonly led = inject(Led);
  protected readonly roles = inject(RoleChoice);

  protected readonly icon = LucideDrama;
  /** For spectators in the lobby; the leaders have the role setup itself. */
  protected readonly shown = computed(
    () =>
      this.store.state()?.stage === 'lobby' &&
      this.store.seesAll() &&
      !this.store.isLeader() &&
      this.roles.total() > 0,
  );
  protected readonly groups = computed(() =>
    this.led
      .playable()
      .map((group) => {
        const tokens = group.roles
          .filter((role) => this.roles.chosen().has(role.id))
          .map((role) => ({
            ...this.led.look(role),
            id: role.id,
            name: this.i18n.character(role.name),
            tone: group.side,
            about: this.i18n.character(role.ability),
            count: this.roles.chosen().get(role.id) ?? 0,
          }));
        return {
          ...group,
          tokens,
          count: tokens.reduce((sum, token) => sum + token.count, 0),
        };
      })
      .filter((group) => group.tokens.length > 0),
  );
}
