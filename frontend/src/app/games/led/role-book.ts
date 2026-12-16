import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Led } from './led';

/** All roles that might be in the game, for everybody to look up. */
@Component({
  selector: 'app-role-book',
  template: `
    @if (led.set(); as set) {
      <details class="panel">
        <summary class="text-lg font-semibold">Regeln und Rollen: {{ set.name }}</summary>
        <p class="mt-3 text-pretty">{{ set.intro }}</p>
        <ul class="mt-3 list-disc space-y-1 pl-5 text-sm">
          @for (rule of rules(); track $index) {
            <li class="text-pretty">{{ rule }}</li>
          }
        </ul>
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
      </details>
    }
  `,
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
    ];
  });

  protected readonly groups = computed(() => {
    const set = this.led.set();
    return (set?.groups ?? []).map((group) => ({
      ...group,
      roles: set?.roles.filter((role) => role.group === group.id) ?? [],
    }));
  });
}
