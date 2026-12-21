import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideMoonStar } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { Menu } from '../../room/menu';
import { RoleToken, SeatToken } from '../../room/role-token';
import { Led } from './led';
import { NightStep, Role } from './protocol';

type Night = 'firstNight' | 'otherNights';

interface Entry {
  id: string;
  name: string;
  /** Missing for a step of the night that belongs to no role. */
  token?: SeatToken;
}

/**
 * In which order the roles of the set wake up, on the first night and on the others,
 * for everybody to look up: a menu on the right edge of the board, which can stay
 * open beside it. Only names, nothing of what the game masters do then.
 */
@Component({
  selector: 'app-night-order',
  imports: [Menu, RoleToken, TranslatePipe],
  template: `
    @if (nights().length) {
      <app-menu
        name="night-order"
        edge="right"
        pinnable
        [label]="'games.led.nightOrder.label' | translate"
        [icon]="icon"
      >
        @for (night of nights(); track night.id) {
          <section [attr.aria-labelledby]="'night-order-' + night.id">
            <h3 class="font-semibold" [id]="'night-order-' + night.id">
              {{ 'games.led.nightOrder.' + night.id | translate }}
              @if (night.tonight) {
                <span class="text-lamp text-sm font-normal">
                  {{ 'games.led.nightOrder.tonight' | translate }}
                </span>
              }
            </h3>
            <ol class="mt-2 space-y-1.5">
              @for (entry of night.entries; track entry.id) {
                <li class="flex min-h-9 items-center gap-3">
                  @if (entry.token; as token) {
                    <app-role-token class="size-9 shrink-0" aria-hidden="true" [token]="token" />
                    <span class="font-medium">{{ entry.name }}</span>
                  } @else {
                    <span class="w-9 shrink-0" aria-hidden="true"></span>
                    <span class="text-muted text-sm italic">{{ entry.name }}</span>
                  }
                </li>
              }
            </ol>
          </section>
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NightOrder {
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);
  protected readonly icon = LucideMoonStar;

  protected readonly nights = computed(() => {
    const set = this.led.set();
    if (!set) return [];
    const state = this.led.state();
    const night = state?.phase === 'night' ? state.round : 0;
    const people = this.led.players().length;
    return (['firstNight', 'otherNights'] as const)
      .map((id) => ({
        id,
        tonight: night > 0 && (night === 1) === (id === 'firstNight'),
        entries: this.entries(set.roles, set.nightSteps ?? [], id, people),
      }))
      .filter((night) => night.entries.some((entry) => entry.token));
  });

  private entries(roles: Role[], steps: NightStep[], night: Night, people: number): Entry[] {
    const local = (text: Role['name']) => this.i18n.character(text);
    const entries: (Entry & { order: number })[] = [
      ...roles
        .filter((role) => (role[night] ?? 0) > 0)
        .map((role) => ({
          order: role[night] ?? 0,
          id: role.id,
          name: local(role.name),
          token: { ...this.led.look(role), name: local(role.name) },
        })),
      ...steps
        .filter((step) => (step[night] ?? 0) > 0 && people >= (step.minPlayers ?? 0))
        .map((step) => ({
          order: step[night] ?? 0,
          id: `step-${step.id}`,
          name: local(step.name),
        })),
    ];
    return entries.sort((a, b) => a.order - b.order);
  }
}
