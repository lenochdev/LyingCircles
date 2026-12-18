import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Led } from './led';
import { Side } from './protocol';
import { RoleOptions } from './role-options';

/** The own role. */
@Component({
  selector: 'app-role-card',
  imports: [LocalPipe, RoleOptions, SecretCard, TranslatePipe],
  template: `
    @if (role() || led.running()) {
      <app-secret-card [title]="'games.led.roleCard.title' | translate">
        @if (role(); as role) {
          <p class="mt-1 text-2xl font-bold">{{ role.name | local }}</p>
          <p [class.text-evil]="side() === 'evil'" [class.text-good]="side() === 'good'">
            {{ group() }},
            {{ led.sideName(side()) || ('games.led.roleCard.unknownSide' | translate) }}
          </p>
          <p class="mt-2 text-pretty">{{ role.ability | local }}</p>
        } @else if (led.sideName(side()); as name) {
          <p class="mt-1 text-pretty">
            {{ 'games.led.roleCard.sideOnly' | translate: { side: name } }}
          </p>
        } @else {
          <p class="text-muted mt-1">{{ 'games.led.roleCard.none' | translate }}</p>
        }
        @if (allies(); as allies) {
          <p class="mt-2 text-pretty">
            {{ 'games.led.roleCard.allies' | translate: { names: allies } }}
          </p>
        }
        @if (led.running()) {
          <details class="mt-3">
            <summary class="text-muted text-sm">
              {{ 'games.led.roleCard.change' | translate }}
            </summary>
            <select
              appRoleOptions
              class="field mt-2"
              [attr.aria-label]="'games.led.roleCard.role' | translate"
              [chosen]="role()?.id"
              (change)="changeRole($event)"
            >
              <option value="" [selected]="!role()">
                {{ 'games.led.roleCard.noRole' | translate }}
              </option>
            </select>
            @if (role()) {
              <select
                class="field mt-2"
                [attr.aria-label]="'games.led.roleCard.side' | translate"
                (change)="changeSide($event)"
              >
                @if (!side()) {
                  <option value="" selected disabled>
                    {{ 'games.led.roleCard.unknownSide' | translate }}
                  </option>
                }
                @for (option of sides; track option) {
                  <option [value]="option" [selected]="option === side()">
                    {{ led.sideName(option) }}
                  </option>
                }
              </select>
            }
            <p class="text-muted mt-2 text-sm text-pretty">
              {{ 'games.led.roleCard.private' | translate }}
            </p>
          </details>
        }
      </app-secret-card>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleCard {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly sides: Side[] = ['good', 'evil'];
  protected readonly role = computed(() => this.led.role(this.led.state()?.role));
  protected readonly allies = computed(() =>
    this.led
      .state()
      ?.allies?.map((id) => this.store.name(id))
      .join(', '),
  );
  /** Not always that of the role, and some people have to find out. */
  protected readonly side = computed(() => this.led.state()?.side);
  protected readonly group = computed(() =>
    this.i18n.local(this.led.set()?.groups.find((g) => g.id === this.role()?.group)?.name),
  );

  protected changeRole(event: Event): void {
    this.led.send({ type: 'setOwnRole', role: (event.target as HTMLSelectElement).value });
  }

  protected changeSide(event: Event): void {
    const side = (event.target as HTMLSelectElement).value as Side;
    this.led.send({ type: 'setOwnRole', role: this.role()?.id ?? '', side });
  }
}
