import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Council } from './council';

/** Who you are, whom you know and what you have found out as chair. */
@Component({
  selector: 'app-council-role',
  imports: [SecretCard, TranslatePipe],
  template: `
    @if (game.state(); as state) {
      @if (state.phase && state.role; as role) {
        <app-secret-card [title]="'games.council.roleCard.title' | translate">
          @switch (role) {
            @case ('pilot') {
              <p class="text-good mt-1 text-2xl font-bold">
                {{ 'games.council.roleCard.pilot' | translate }}
              </p>
              <p class="mt-2 text-pretty">{{ 'games.council.roleCard.pilotGoal' | translate }}</p>
            }
            @case ('smuggler') {
              <p class="text-evil mt-1 text-2xl font-bold">
                {{ 'games.council.roleCard.smuggler' | translate }}
              </p>
              <p class="mt-2 text-pretty">
                {{ 'games.council.roleCard.smugglerGoal' | translate }}
              </p>
            }
            @case ('crow') {
              <p class="text-evil mt-1 text-2xl font-bold">
                {{ 'games.council.roleCard.crow' | translate }}
              </p>
              <p class="mt-2 text-pretty">{{ 'games.council.roleCard.crowGoal' | translate }}</p>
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

  private readonly i18n = inject(I18n);
  protected readonly facts = computed(() => {
    const state = this.game.state();
    const known = Object.entries(state?.known ?? {});
    const named = (role: string) =>
      known
        .filter(([, r]) => r === role)
        .map(([id]) => this.store.name(id))
        .join(', ');
    const lines: string[] = [];
    if (named('crow')) {
      lines.push(this.i18n.t('games.council.roleCard.crowIs', { names: named('crow') }));
    }
    if (named('smuggler')) {
      lines.push(this.i18n.t('games.council.roleCard.alsoSmugglers', { names: named('smuggler') }));
    }
    if (state?.role === 'crow' && known.length === 0) {
      lines.push(this.i18n.t('games.council.roleCard.unknown'));
    }
    for (const [id, faction] of Object.entries(state?.checked ?? {})) {
      lines.push(
        this.i18n.t('games.council.roleCard.checked', { name: this.store.name(id), faction }),
      );
    }
    return lines;
  });
}
