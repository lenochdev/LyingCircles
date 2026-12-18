import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../core/room-store';

/** Tells hosts that the game has stopped because somebody is gone, and lets it go on. */
@Component({
  selector: 'app-absent-panel',
  imports: [TranslatePipe],
  template: `
    @if (absent().length) {
      <section class="panel" aria-labelledby="absent-title">
        <h2 id="absent-title" class="panel-title">{{ 'room.absentPanel.title' | translate }}</h2>
        @for (person of absent(); track person.id) {
          <p class="not-first-of-type:mt-3 text-pretty">
            {{ 'room.absentPanel.offline' | translate: { name: person.name } }}
          </p>
          <button
            type="button"
            class="btn mt-1 w-full"
            (click)="store.send({ type: 'skip', target: person.id })"
          >
            {{ 'room.absentPanel.skip' | translate: { name: person.name } }}
          </button>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AbsentPanel {
  protected readonly store = inject(RoomStore);

  protected readonly absent = computed(() => {
    const state = this.store.state();
    const waiting = new Set(state?.stage === 'running' ? state.waiting : []);
    return this.store.players().filter((p) => waiting.has(p.id) && !p.online);
  });
}
