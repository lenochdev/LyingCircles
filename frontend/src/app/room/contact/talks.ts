import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { nameList } from './conversations';

/** Whether the list of talks has something to say to you. */
export function seesTalks(store: RoomStore): boolean {
  const state = store.state();
  return (
    (store.isLeader() || store.seesAll() || (state?.comm.showTalks ?? false)) &&
    (state?.comm.privateTalk !== 'off' || (state?.talks?.length ?? 0) > 0)
  );
}

/**
 * Who talks alone with whom right now. Leaders and spectators who see everything
 * always see it, the others only if the leaders show it to them. The server does
 * not tell them otherwise. Leaders come along, and spectators listen in.
 */
@Component({
  selector: 'app-talks',
  imports: [TranslatePipe],
  template: `
    @if (shown()) {
      <section class="panel" aria-labelledby="talks-title">
        <h2 id="talks-title" class="panel-title">{{ 'room.contact.talks.title' | translate }}</h2>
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
                  [attr.aria-label]="
                    'room.contact.talks.joinOne' | translate: { names: talk.names }
                  "
                  (click)="store.send({ type: 'move', space: talk.space })"
                >
                  {{ 'room.contact.talks.join' | translate }}
                </button>
              } @else if (listensIn() && !talk.here) {
                <button
                  type="button"
                  class="btn text-sm"
                  [attr.aria-label]="
                    'room.contact.talks.listenOne' | translate: { names: talk.names }
                  "
                  (click)="store.send({ type: 'move', space: talk.space })"
                >
                  {{ 'room.contact.talks.listen' | translate }}
                </button>
              }
            </li>
          } @empty {
            <li class="text-muted text-sm">{{ 'room.contact.talks.none' | translate }}</li>
          }
        </ul>
        @if (store.isLeader()) {
          <p class="text-muted mt-3 text-sm text-pretty">
            {{
              (public() ? 'room.contact.talks.everybody' : 'room.contact.talks.leadersOnly')
                | translate
            }}
          </p>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Talks {
  protected readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  protected readonly public = computed(() => this.store.state()?.comm.showTalks ?? false);
  /** Whoever sees everything from the gallery may listen in, see GalleryPanel. */
  protected readonly listensIn = computed(() => this.store.inGallery() && this.store.seesAll());
  protected readonly shown = computed(() => seesTalks(this.store));

  protected readonly talks = computed(() => {
    const state = this.store.state();
    const you = state?.you.id;
    const t = (key: string, args?: Record<string, string>) => this.i18n.t(key, args);
    return (state?.talks ?? []).map(({ space, peers }) => {
      const inside = (state?.people ?? []).filter((person) => person.space === space);
      const missing = peers.filter((id) => !inside.some((person) => person.id === id));
      const guests = inside.filter((person) => !peers.includes(person.id));
      return {
        space,
        here: state?.you.space === space,
        names: nameList(
          [...peers.filter((id) => id === you), ...peers.filter((id) => id !== you)].map((id) =>
            id === you ? t('room.contact.talks.you') : this.store.name(id),
          ),
          this.i18n.lang(),
        ),
        note: [
          ...missing.map((id) =>
            id === you
              ? t('room.contact.talks.youNotYet')
              : t('room.contact.talks.notYet', { name: this.store.name(id) }),
          ),
          ...guests.map(({ id, name }) =>
            id === you ? t('room.contact.talks.youIn') : t('room.contact.talks.isIn', { name }),
          ),
        ].join(' '),
      };
    });
  });
}
