import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Rules } from '../../room/rules';
import { Led } from './led';

/** All roles that might be in the game, for everybody to look up. */
@Component({
  selector: 'app-role-book',
  imports: [Rules],
  template: `
    @if (led.set(); as set) {
      <app-rules [title]="'Regeln und Rollen: ' + set.name" [intro]="set.intro" [rules]="rules()">
        @for (group of groups(); track group.id) {
          <h3
            class="mt-4 font-semibold"
            [class.text-evil]="group.side === 'evil'"
            [class.text-good]="group.side === 'good'"
          >
            {{ group.name }}
          </h3>
          <dl class="mt-1 space-y-2">
            @for (role of group.roles; track role.id) {
              <div>
                <dt class="font-medium">
                  {{ role.name }}{{ (role.max ?? 1) > 1 ? ' (mehrfach möglich)' : '' }}
                </dt>
                <dd class="text-muted text-sm text-pretty">{{ role.ability }}</dd>
              </div>
            }
          </dl>
        }
        @if (jinxes().length) {
          <h3 class="mt-4 font-semibold">Wenn zwei Rollen zusammentreffen</h3>
          <dl class="mt-1 space-y-2">
            @for (jinx of jinxes(); track $index) {
              <div>
                <dt class="font-medium">{{ jinx.roles }}</dt>
                <dd class="text-muted text-sm text-pretty">{{ jinx.reason }}</dd>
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

  protected readonly rules = computed(() => {
    const rules = this.led.state()?.rules;
    return [
      'Nachts sind alle für sich. Die Spielleitung weckt, wer etwas tun darf.',
      rules?.vote === 'ballot'
        ? 'Am Tag wählen alle gleichzeitig. Wer die meisten Stimmen bekommt, muss gehen. Bei Gleichstand trifft es niemanden.'
        : 'Am Tag nominiert ihr reihum und hebt die Hand. Es trifft, wer die meisten Hände bekommt, mindestens aber von der Hälfte derer, die noch im Spiel sind.',
      rules?.talks
        ? 'Tagsüber könnt ihr euch in Nebenräume zurückziehen und die Tür abschließen.'
        : 'Tagsüber bleiben alle zusammen.',
      rules?.reveal
        ? 'Wer ausscheidet, zeigt die eigene Rolle.'
        : 'Wer ausscheidet, behält die eigene Rolle für sich.',
      rules?.ghostVote
        ? 'Wer ausgeschieden ist, redet weiter mit und hat noch genau eine Stimme.'
        : 'Wer ausgeschieden ist, stimmt nicht mehr ab.',
      ...(rules?.vote === 'nominations' && rules.clockwise
        ? [
            'Gezählt wird reihum, zuletzt die nominierte Person. Bis du dran bist, kannst du die Hand heben oder senken.',
          ]
        : []),
      ...(rules?.travellers
        ? [
            'Wer später kommt, kann noch einsteigen und ist dann meist auf Reisen: Alle kennen die Rolle, aber nicht die Seite. Wer auf Reisen ist, wird nicht nominiert, sondern ins Exil geschickt. Dafür braucht es die Hälfte aller, auch der Ausgeschiedenen.',
          ]
        : []),
      ...(this.led.set()?.bootlegger ?? []),
    ];
  });

  protected readonly jinxes = computed(() =>
    (this.led.set()?.jinxes ?? []).map(({ roles, reason }) => ({
      roles: roles.map((id) => this.led.role(id)?.name ?? id).join(' und '),
      reason,
    })),
  );

  protected readonly groups = this.led.groups;
}
