import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { RoomStore } from '../core/room-store';

/** Where everybody is, and the ways to go somewhere else. Talks have a list of their own. */
@Component({
  selector: 'app-spaces',
  imports: [TranslatePipe],
  template: `
    <section class="panel" aria-labelledby="spaces-title">
      <h2 id="spaces-title" class="panel-title">{{ 'room.spaces.title' | translate }}</h2>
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
              <span
                >{{ space.name }}{{ space.locked ? ('room.spaces.locked' | translate) : '' }}</span
              >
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
                [attr.aria-label]="
                  (space.locked ? 'room.spaces.unlockOne' : 'room.spaces.lockOne')
                    | translate: { space: space.name }
                "
                (click)="lock(space.id, !space.locked)"
              >
                {{ (space.locked ? 'room.spaces.unlock' : 'room.spaces.lock') | translate }}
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
  private readonly i18n = inject(I18n);

  /** Why you have to stay where you are, if that is so. */
  readonly confined = input<string | null>(null);
  /** Leaves out spaces that do not matter to you. */
  readonly relevant = input<(id: string) => boolean>(() => true);

  protected readonly spaces = computed(() => {
    const state = this.store.state();
    if (!state) return [];
    const { you } = state;
    const spaces = state.spaces.filter(({ id, private: talk }) => !talk && this.relevant()(id));
    return spaces.map((space) => {
      const here = state.you.space === space.id;
      return {
        ...space,
        name: this.i18n.local(space.name),
        here,
        canEnter: you.leads || (!this.confined() && !space.locked),
        canLock: !space.open && (here || you.leads),
        people: [...this.store.leaders(), ...this.store.players()]
          .filter((p) => p.space === space.id)
          .map((p) => p.name)
          .join(', '),
      };
    });
  });

  protected enter(space: string): void {
    if (this.store.state()?.you.space === space) return;
    this.store.send({ type: 'move', space });
  }

  protected lock(space: string, on: boolean): void {
    this.store.send({ type: 'lock', space, on });
  }
}
