import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';

/**
 * What the leaders let everybody know about the whole game. Spectators also see what
 * the leaders keep to themselves, unless they cover it.
 */
@Component({
  selector: 'app-table-info',
  imports: [TranslatePipe],
  template: `
    @if (lines().length) {
      <section class="panel" aria-labelledby="table-info-title">
        <h2 id="table-info-title" class="panel-title">
          {{ 'games.led.tableInfo.title' | translate }}
        </h2>
        <ul class="space-y-1">
          @for (line of lines(); track $index) {
            <li class="text-pretty">
              <span class="font-medium">{{ line.title }}</span>
              @if (line.text) {
                <span class="text-muted text-sm"> {{ line.text }}</span>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableInfo {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly lines = computed(() => {
    const local = this.i18n.local.bind(this.i18n);
    const state = this.led.state();
    const ended = this.store.state()?.stage === 'ended';
    const all = this.store.showsAll();
    // Players have their own in their own menu, and nobody else sees those.
    const bluffs = all ? this.led.bluffs() : [];
    // Leaders have all of it in their tools while the game is running.
    if (this.store.isLeader() && !ended) return [];
    const secret = (text: string, on: boolean) =>
      on ? this.i18n.t('games.led.tableInfo.secret', { text }) : text;
    return [
      ...(state?.markers ?? [])
        .filter((marker) => all || marker.public)
        .map((marker) => ({
          title: this.led.markerText(marker),
          text: secret('', !marker.public),
        })),
      ...this.led
        .fabled()
        .map((role) => ({ title: `${local(role.name)}:`, text: local(role.ability) })),
      ...(bluffs.length
        ? [
            {
              title: this.i18n.t('games.led.tableInfo.bluffs', { ended: ended ? 'yes' : 'no' }),
              text: secret(bluffs.map((role) => local(role.name)).join(', '), !ended),
            },
          ]
        : []),
    ];
  });
}
