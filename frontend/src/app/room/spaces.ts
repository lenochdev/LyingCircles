import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HALL } from '../core/protocol';
import { RoomStore } from '../core/room-store';

@Component({
  selector: 'app-spaces',
  template: `
    <section class="panel" aria-labelledby="spaces-title">
      <h2 id="spaces-title" class="panel-title">Räume</h2>
      @if (confined(); as reason) {
        <p class="text-muted mb-3 text-sm text-pretty">{{ reason }}</p>
      }
      <ul class="space-y-1">
        @for (space of spaces(); track space.id) {
          <li class="flex items-center gap-1">
            <button
              type="button"
              class="btn min-w-0 flex-1 flex-col items-start gap-0 text-left"
              [class.bg-transparent]="!space.here"
              [attr.aria-current]="space.here ? 'location' : null"
              [disabled]="!space.canEnter && !space.here"
              (click)="enter(space.id)"
            >
              <span>{{ space.name }}{{ space.locked ? ' (verschlossen)' : '' }}</span>
              @if (space.people) {
                <span class="text-muted max-w-full truncate text-sm font-normal">{{
                  space.people
                }}</span>
              }
            </button>
            @if (space.canLock) {
              <button
                type="button"
                class="btn btn-quiet text-sm"
                [attr.aria-label]="space.name + (space.locked ? ' aufschließen' : ' abschließen')"
                (click)="lock(space.id, !space.locked)"
              >
                {{ space.locked ? 'Aufschließen' : 'Abschließen' }}
              </button>
            }
          </li>
        }
      </ul>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Spaces {
  private readonly store = inject(RoomStore);

  protected readonly confined = computed(() => {
    const state = this.store.state();
    if (!state || state.you.isLeader) return null;
    if (state.phase === 'night') {
      return 'Nachts bleibst du in deiner Kammer. Dort besucht dich die Spielleitung.';
    }
    if (state.nominationsOpen) {
      return 'Während der Nominierungen bleiben alle im Kuppelsaal.';
    }
    return null;
  });

  protected readonly spaces = computed(() => {
    const state = this.store.state();
    if (!state) return [];
    return state.spaces.map((space) => {
      const here = state.you.space === space.id;
      return {
        ...space,
        here,
        canEnter: state.you.isLeader || (!this.confined() && !space.locked),
        canLock: space.id !== HALL && (here || state.you.isLeader),
        people: [...state.leaders, ...state.players]
          .filter((p) => p.space === space.id)
          .map((p) => p.name)
          .join(', '),
      };
    });
  });

  protected enter(space: string): void {
    this.store.send({ type: 'move', space });
  }

  protected lock(space: string, on: boolean): void {
    this.store.send({ type: 'lock', space, on });
  }
}
