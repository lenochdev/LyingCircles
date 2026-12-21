import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, CharacterPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Led } from './led';

/** The own role, once it is handed out. It shines when it is. */
@Component({
  selector: 'app-role-card',
  imports: [CharacterPipe, SecretCard, TranslatePipe],
  template: `
    @if (role() || led.running() || led.state()?.dealt) {
      @for (flash of [led.dealt()]; track flash) {
        <app-secret-card
          [class.card-dealt]="flash > 0"
          [title]="'games.led.roleCard.title' | translate"
        >
          @if (role(); as role) {
            <p class="mt-1 text-2xl font-bold">{{ role.name | character }}</p>
            <p [class.text-evil]="side() === 'evil'" [class.text-good]="side() === 'good'">
              {{ group() }},
              {{ led.sideName(side()) || ('games.led.roleCard.unknownSide' | translate) }}
            </p>
            <p class="mt-2 text-pretty">{{ role.ability | character }}</p>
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
            <p class="text-muted mt-3 text-sm text-pretty">
              {{ 'games.led.roleCard.token' | translate }}
            </p>
          }
        </app-secret-card>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleCard {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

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
    this.i18n.character(this.led.set()?.groups.find((g) => g.id === this.role()?.group)?.name),
  );
}
