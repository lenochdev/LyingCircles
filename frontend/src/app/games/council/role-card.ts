import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Council, FACTIONS } from './council';

/** Who you are, whom you know and what you have found out as chair. */
@Component({
  selector: 'app-council-role',
  imports: [SecretCard],
  template: `
    @if (game.state(); as state) {
      @if (state.phase && state.role; as role) {
        <app-secret-card title="Deine Rolle">
          @switch (role) {
            @case ('pilot') {
              <p class="text-good mt-1 text-2xl font-bold">Du gehörst zu den Lotsen</p>
              <p class="mt-2 text-pretty">
                Bring fünf Licht-Erlasse durch oder sorge dafür, dass die Nebelkrähe ausgeschlossen
                wird.
              </p>
            }
            @case ('smuggler') {
              <p class="text-evil mt-1 text-2xl font-bold">Du gehörst zu den Schmugglern</p>
              <p class="mt-2 text-pretty">
                Bring Nebel-Erlasse durch. Nach dem dritten gewinnt ihr auch, wenn die Nebelkrähe
                ins Hafenamt gewählt wird.
              </p>
            }
            @case ('crow') {
              <p class="text-evil mt-1 text-2xl font-bold">Du bist die Nebelkrähe</p>
              <p class="mt-2 text-pretty">
                Gewinne Vertrauen und bleib unerkannt. Nach drei Nebel-Erlassen gewinnen die
                Schmuggler, sobald du ins Hafenamt gewählt wirst.
              </p>
            }
          }
          @for (line of facts(); track line) {
            <p class="mt-2 text-pretty">{{ line }}</p>
          }
        </app-secret-card>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleCard {
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Council);

  protected readonly facts = computed(() => {
    const state = this.game.state();
    const known = Object.entries(state?.known ?? {});
    const named = (role: string) =>
      known
        .filter(([, r]) => r === role)
        .map(([id]) => this.store.name(id))
        .join(', ');
    const lines: string[] = [];
    if (named('crow')) lines.push(`Die Nebelkrähe ist ${named('crow')}.`);
    if (named('smuggler')) lines.push(`Auch Schmuggler: ${named('smuggler')}`);
    if (state?.role === 'crow' && known.length === 0) {
      lines.push('Deine Leute kennen dich, aber du kennst sie nicht.');
    }
    for (const [id, faction] of Object.entries(state?.checked ?? {})) {
      lines.push(`Überprüft: ${this.store.name(id)} gehört zu den ${DATIVE[faction]}.`);
    }
    return lines;
  });
}

const DATIVE: typeof FACTIONS = { pilots: 'Lotsen', smugglers: 'Schmugglern' };
