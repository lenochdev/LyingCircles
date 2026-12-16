import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';

/** The notes of the leaders, for somebody who is allowed to see them. */
@Component({
  selector: 'app-notes',
  template: `
    @if (led.state()?.grimoire) {
      <section class="panel" aria-labelledby="notes-title">
        <h2 id="notes-title" class="panel-title">Notizen der Spielleitung</h2>
        @if (store.covered()) {
          <p class="text-muted text-sm">Verdeckt, solange auch deine Rolle verdeckt ist.</p>
        } @else {
          <p class="text-muted mb-3 text-sm">Du siehst sie bis zum nächsten Morgen.</p>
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
            <p class="mt-3 text-sm text-pretty">Nicht im Spiel: {{ bluffs }}</p>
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

  protected readonly entries = computed(() => {
    const notes = this.led.state()?.grimoire?.players ?? {};
    return this.store
      .players()
      .filter(({ id }) => id in notes)
      .map(({ id, name }) => {
        const { role, shown, side, alive, markers = [] } = notes[id];
        const believed = this.led.role(shown)?.name;
        return {
          id,
          name,
          side,
          role: this.led.role(role)?.name ?? 'noch keine Rolle',
          details: [
            believed ? `hält sich für: ${believed}` : '',
            alive ? '' : (this.led.set()?.words.dead ?? ''),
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
      ?.grimoire?.bluffs?.map((id) => this.led.role(id)?.name ?? id)
      .join(', '),
  );
}
