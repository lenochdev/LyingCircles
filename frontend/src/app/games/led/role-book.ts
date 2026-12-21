import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideScrollText } from '@lucide/angular';
import { I18n, CharacterPipe } from '../../core/i18n';
import { Menu } from '../../room/menu';
import { RoleToken } from '../../room/role-token';
import { Rules } from '../../room/rules';
import { Led } from './led';

/**
 * The rules, and all roles that might be in the game, for everybody to look up:
 * a book and a script on the right edge of the board.
 */
@Component({
  selector: 'app-role-book',
  imports: [CharacterPipe, Menu, RoleToken, Rules, TranslatePipe],
  template: `
    @if (led.set(); as set) {
      <app-rules
        [title]="'games.led.roleBook.rules' | translate: { name: i18n.character(set.name) }"
        [intro]="set.intro | character"
        [rules]="rules()"
      />
      <app-menu
        name="script"
        edge="right"
        pinnable
        [label]="'games.led.roleBook.script' | translate: { name: i18n.character(set.name) }"
        [icon]="scroll"
      >
        <!-- Something to focus, so that the list scrolls with the keyboard too. -->
        <div
          role="region"
          tabindex="0"
          class="rounded"
          [attr.aria-label]="
            'games.led.roleBook.script' | translate: { name: i18n.character(set.name) }
          "
        >
          @for (group of groups(); track group.id) {
            @if (group.roles.length) {
              <h3
                class="font-semibold not-first:mt-4"
                [class.text-evil]="group.side === 'evil'"
                [class.text-good]="group.side === 'good'"
              >
                {{ group.name | character }}
              </h3>
              <dl class="mt-1 space-y-2">
                @for (entry of group.roles; track entry.role.id) {
                  <div>
                    <dt class="flex items-center gap-3 font-medium">
                      <app-role-token
                        class="size-9 shrink-0"
                        aria-hidden="true"
                        [token]="entry.token"
                      />
                      <span>
                        {{ entry.role.name | character }}
                        @if ((entry.role.max ?? 1) > 1) {
                          {{ 'games.led.roleBook.several' | translate }}
                        }
                      </span>
                    </dt>
                    <dd class="text-muted pl-12 text-sm text-pretty">
                      {{ entry.role.ability | character }}
                    </dd>
                  </div>
                }
              </dl>
            }
          }
          @if (pairRules().length) {
            <h3 class="mt-4 font-semibold">{{ 'games.led.roleBook.pairRules' | translate }}</h3>
            <dl class="mt-1 space-y-2">
              @for (rule of pairRules(); track $index) {
                <div>
                  <dt class="font-medium">{{ rule.roles }}</dt>
                  <dd class="text-muted text-sm text-pretty">{{ rule.text | character }}</dd>
                </div>
              }
            </dl>
          }
        </div>
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleBook {
  protected readonly led = inject(Led);
  protected readonly i18n = inject(I18n);
  protected readonly scroll = LucideScrollText;

  protected readonly rules = computed(() => {
    const rules = this.led.state()?.rules;
    const hideRoles = this.led.modifiers().includes('hideRoles');
    const hideSides = this.led.modifiers().includes('hideSides');
    const t = (key: string) => this.i18n.t(`games.led.roleBook.${key}`);
    return [
      t('night'),
      t(rules?.vote === 'ballot' ? 'ballot' : 'nominations'),
      t(rules?.talks ? 'talks' : 'noTalks'),
      t(rules?.reveal ? 'reveal' : 'hide'),
      t(rules?.ghostVote ? 'ghostVote' : 'noGhostVote'),
      ...(rules?.vote === 'nominations' && rules.clockwise ? [t('clockwise')] : []),
      ...(rules?.travellers ? [t('travellers')] : []),
      ...(rules?.vote === 'nominations' && rules.nominateDead ? [t('nominateDead')] : []),
      ...(hideRoles || hideSides
        ? [t(hideRoles ? (hideSides ? 'unknownBoth' : 'unknownRole') : 'unknownSide')]
        : []),
      ...(rules?.bluffs ? [t('bluffs')] : []),
      ...(this.led.set()?.specialRules ?? []).map((rule) => this.i18n.character(rule)),
    ];
  });

  protected readonly pairRules = computed(() => {
    const list = new Intl.ListFormat(this.i18n.lang(), { type: 'conjunction' });
    return (this.led.set()?.pairRules ?? []).map(({ roles, text }) => ({
      roles: list.format(roles.map((id) => this.led.roleName(id) ?? id)),
      text,
    }));
  });

  /** The groups of roles, each role with its token as it lies in the circle. */
  protected readonly groups = computed(() =>
    this.led.groups().map((group) => ({
      ...group,
      roles: group.roles.map((role) => ({
        role,
        token: { name: this.i18n.character(role.name), ...this.led.look(role) },
      })),
    })),
  );
}
