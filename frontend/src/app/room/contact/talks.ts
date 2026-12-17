import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';

/** Whether the list of talks has something to say to you. */
export function seesTalks(store: RoomStore): boolean {
  const state = store.state();
  return (
    (store.isLeader() || (state?.comm.showTalks ?? false)) &&
    (state?.comm.privateTalk !== 'off' || (state?.talks?.length ?? 0) > 0)
  );
}

/**
 * Who talks alone with whom right now. Leaders always see it, the others only if
 * the leaders show it to them. The server does not tell them otherwise.
 */
@Component({
  selector: 'app-talks',
  template: `
    @if (shown()) {
      <section class="panel" aria-labelledby="talks-title">
        <h2 id="talks-title" class="panel-title">Laufende Einzelgespräche</h2>
        <ul class="space-y-2">
          @for (talk of talks(); track talk.space) {
            <li class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div class="min-w-0 flex-1">
                <p class="font-medium text-pretty">{{ talk.names }}</p>
                <p class="text-muted text-sm text-pretty empty:hidden">{{ talk.note }}</p>
              </div>
              @if (store.isLeader() && !talk.here) {
                <button
                  type="button"
                  class="btn text-sm"
                  [attr.aria-label]="'Zu ' + talk.names + ' dazukommen'"
                  (click)="store.send({ type: 'move', space: talk.space })"
                >
                  Dazukommen
                </button>
              }
            </li>
          } @empty {
            <li class="text-muted text-sm">Gerade spricht niemand allein.</li>
          }
        </ul>
        @if (store.isLeader()) {
          <p class="text-muted mt-3 text-sm text-pretty">
            {{ public() ? 'Das sehen alle.' : 'Das sieht nur die Spielleitung.' }}
          </p>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Talks {
  protected readonly store = inject(RoomStore);

  protected readonly public = computed(() => this.store.state()?.comm.showTalks ?? false);
  protected readonly shown = computed(() => seesTalks(this.store));

  protected readonly talks = computed(() => {
    const state = this.store.state();
    const you = state?.you.id;
    return (state?.talks ?? []).map(({ space, peers }) => {
      const inside = (state?.people ?? []).filter((person) => person.space === space);
      const missing = peers.filter((id) => !inside.some((person) => person.id === id));
      const guests = inside.filter((person) => !peers.includes(person.id));
      return {
        space,
        here: state?.you.space === space,
        names: (peers[1] === you ? [you, peers[0]] : peers)
          .map((id) => (id === you ? 'Du' : this.store.name(id)))
          .join(' und '),
        note: [
          ...missing.map((id) =>
            id === you ? 'Du bist noch nicht da.' : `${this.store.name(id)} ist noch nicht da.`,
          ),
          ...guests.map(({ id, name }) => (id === you ? 'Du bist dabei.' : `${name} ist dabei.`)),
        ].join(' '),
      };
    });
  });
}
