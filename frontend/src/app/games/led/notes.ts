import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';

/** The notes of the leaders, for somebody who is allowed to see them. */
@Component({
  selector: 'app-notes',
  imports: [TranslatePipe],
  template: `
    @if (led.state()?.grimoire) {
      <section class="panel" aria-labelledby="notes-title">
        <h2 id="notes-title" class="panel-title">{{ 'games.led.notes.title' | translate }}</h2>
        @if (store.covered()) {
          <p class="text-muted text-sm">{{ 'games.led.notes.covered' | translate }}</p>
        } @else {
          <p class="text-muted mb-3 text-sm">{{ 'games.led.notes.until' | translate }}</p>
          <ul class="space-y-2">
            @for (entry of entries(); track entry.id) {
              <li>
                <p>
                  <span class="font-medium">{{ entry.name }}:</span>
                  {{ entry.role }}
                  <span
                    class="text-sm"
                    [class.text-evil]="entry.side === 'evil'"
                    [class.text-good]="entry.side === 'good'"
                    >{{ led.sideName(entry.side) }}</span
                  >
                </p>
                @if (entry.details) {
                  <p class="text-muted text-sm text-pretty">{{ entry.details }}</p>
                }
              </li>
            }
          </ul>
          @if (bluffs(); as bluffs) {
            <p class="mt-3 text-sm text-pretty">
              {{ 'games.led.notes.bluffs' | translate: { names: bluffs } }}
            </p>
          }
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Notes {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  protected readonly entries = computed(() => {
    const notes = this.led.state()?.grimoire?.players ?? {};
    return this.store
      .players()
      .filter(({ id }) => id in notes)
      .map(({ id, name }) => {
        const { role, shown, side, alive, markers = [] } = notes[id];
        const believed = this.led.roleName(shown);
        return {
          id,
          name,
          side,
          role: this.led.roleName(role) ?? this.i18n.t('games.led.notes.noRole'),
          details: [
            believed ? this.i18n.t('games.led.notes.believes', { role: believed }) : '',
            alive ? '' : (this.led.words()?.dead ?? ''),
            ...markers.map((marker) => this.led.markerText(marker)),
          ]
            .filter(Boolean)
            .join(', '),
        };
      });
  });

  protected readonly bluffs = computed(() =>
    this.led
      .state()
      ?.grimoire?.bluffs?.map((id) => this.led.roleName(id) ?? id)
      .join(', '),
  );
}
