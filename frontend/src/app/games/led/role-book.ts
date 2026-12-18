import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { Rules } from '../../room/rules';
import { Led } from './led';

/** All roles that might be in the game, for everybody to look up. */
@Component({
  selector: 'app-role-book',
  imports: [LocalPipe, Rules, TranslatePipe],
  template: `
    @if (led.set(); as set) {
      <app-rules
        [title]="'games.led.roleBook.title' | translate: { name: i18n.local(set.name) }"
        [intro]="set.intro | local"
        [rules]="rules()"
      >
        @for (group of groups(); track group.id) {
          <h3
            class="mt-4 font-semibold"
            [class.text-evil]="group.side === 'evil'"
            [class.text-good]="group.side === 'good'"
          >
            {{ group.name | local }}
          </h3>
          <dl class="mt-1 space-y-2">
            @for (role of group.roles; track role.id) {
              <div>
                <dt class="font-medium">
                  {{ role.name | local }}
                  @if ((role.max ?? 1) > 1) {
                    {{ 'games.led.roleBook.several' | translate }}
                  }
                </dt>
                <dd class="text-muted text-sm text-pretty">{{ role.ability | local }}</dd>
              </div>
            }
          </dl>
        }
        @if (jinxes().length) {
          <h3 class="mt-4 font-semibold">{{ 'games.led.roleBook.jinxes' | translate }}</h3>
          <dl class="mt-1 space-y-2">
            @for (jinx of jinxes(); track $index) {
              <div>
                <dt class="font-medium">{{ jinx.roles }}</dt>
                <dd class="text-muted text-sm text-pretty">{{ jinx.reason | local }}</dd>
              </div>
            }
          </dl>
        }
      </app-rules>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleBook {
  protected readonly led = inject(Led);
  protected readonly i18n = inject(I18n);

  protected readonly rules = computed(() => {
    const rules = this.led.state()?.rules;
    const t = (key: string) => this.i18n.t(`games.led.roleBook.${key}`);
    return [
      t('night'),
      t(rules?.vote === 'ballot' ? 'ballot' : 'nominations'),
      t(rules?.talks ? 'talks' : 'noTalks'),
      t(rules?.reveal ? 'reveal' : 'hide'),
      t(rules?.ghostVote ? 'ghostVote' : 'noGhostVote'),
      ...(rules?.vote === 'nominations' && rules.clockwise ? [t('clockwise')] : []),
      ...(rules?.travellers ? [t('travellers')] : []),
      ...(this.led.set()?.bootlegger ?? []),
    ];
  });

  protected readonly jinxes = computed(() => {
    const list = new Intl.ListFormat(this.i18n.lang(), { type: 'conjunction' });
    return (this.led.set()?.jinxes ?? []).map(({ roles, reason }) => ({
      roles: list.format(roles.map((id) => this.led.roleName(id) ?? id)),
      reason,
    }));
  });

  protected readonly groups = this.led.groups;
}
