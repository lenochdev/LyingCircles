import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';
import { LucideUsers } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { MAX_HOSTS, Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';
import { SeatInfo, describe } from './circle';
import { Contacts } from './contact/contacts';
import { InviteLink } from './invite-link';
import { Menu } from './menu';

/** Everybody at the table in a list and the way to invite more, behind a symbol in the corner. */
@Component({
  selector: 'app-people',
  imports: [Avatar, InviteLink, Menu, NgTemplateOutlet, TranslatePipe],
  template: `
    <app-menu name="people" [label]="'room.people.label' | translate" [icon]="icon">
      @if (menu().open()) {
        <section class="panel" aria-labelledby="people-invite">
          <h3 id="people-invite" class="mb-2 font-semibold">
            {{ 'room.people.invite' | translate }}
          </h3>
          <app-invite-link />
          <p class="text-muted mt-2 text-sm text-pretty">
            {{ 'room.people.inviteNote' | translate }}
          </p>
        </section>
        @if (canStand()) {
          <section class="panel" aria-labelledby="people-seat">
            <h3 id="people-seat" class="mb-1 font-semibold">
              {{ 'room.people.yourSeat' | translate }}
            </h3>
            <p class="text-muted text-sm text-pretty">
              {{
                (store.state()?.stage === 'running'
                  ? 'room.people.standRunning'
                  : 'room.people.standLobby'
                ) | translate
              }}
            </p>
            <button type="button" class="btn mt-2 w-full" (click)="stand()">
              {{ 'room.people.stand' | translate }}
            </button>
          </section>
        }
        @if (store.isHost()) {
          <section class="panel" aria-labelledby="people-chair">
            <h3 id="people-chair" class="mb-1 font-semibold">
              {{ (led() ? 'room.people.yourChair' : 'room.people.yourHost') | translate }}
            </h3>
            <p class="text-muted text-sm text-pretty">{{ leaveNote() | translate }}</p>
            <button type="button" class="btn mt-2 w-full" (click)="leaveLead()">
              {{ (led() ? 'room.people.stand' : 'room.people.giveUp') | translate }}
            </button>
          </section>
        }
        @if (store.leaders().length) {
          <section class="panel" aria-labelledby="people-leaders">
            <h3 id="people-leaders" class="mb-2 font-semibold">
              {{ 'room.people.leaders' | translate }}
            </h3>
            <ul class="space-y-2">
              @for (person of store.leaders(); track person.id) {
                <li class="flex items-center gap-3">
                  <app-avatar class="w-10 shrink-0 text-sm" [person]="person" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-medium">{{ person.name }}</span>
                    <span class="text-muted block text-sm empty:hidden">{{ facts(person) }}</span>
                  </span>
                  @if (mayDemote()) {
                    <button
                      type="button"
                      class="btn btn-quiet min-h-8 py-1 text-sm"
                      [attr.aria-label]="
                        'room.people.letPlayOne' | translate: { name: person.name }
                      "
                      (click)="store.send({ type: 'demote', target: person.id })"
                    >
                      {{ 'room.people.letPlay' | translate }}
                    </button>
                  }
                  @if (mayFollow(person)) {
                    <ng-container
                      *ngTemplateOutlet="followButton; context: { $implicit: person }"
                    />
                  }
                </li>
              }
            </ul>
            @if (mayDemote()) {
              <p class="text-muted mt-2 text-sm text-pretty">
                {{ 'room.people.redeal' | translate }}
              </p>
            }
          </section>
        }
        <section class="panel" aria-labelledby="people-players">
          <h3 id="people-players" class="mb-2 font-semibold">
            {{ 'room.people.players' | translate: { count: players().length } }}
          </h3>
          <ul class="-mx-2">
            @for (person of players(); track person.id) {
              <li>
                <button
                  type="button"
                  class="hover:bg-raised flex w-full items-center gap-3 rounded-lg p-2 text-left"
                  [attr.aria-pressed]="person.id === selected()"
                  (click)="pick(person.id)"
                >
                  <app-avatar
                    class="w-10 shrink-0 text-sm"
                    [person]="person.person"
                    [lit]="person.info.lit"
                  />
                  <span class="min-w-0 flex-1">
                    <span class="flex items-baseline justify-between gap-3">
                      <span class="truncate font-medium">{{ person.name }}</span>
                      @if (person.info.token?.name; as role) {
                        <span
                          class="shrink-0 text-sm"
                          [class.text-evil]="person.info.token?.tone === 'evil'"
                          [class.text-good]="person.info.token?.tone === 'good'"
                          [class.italic]="person.info.token?.noted"
                          aria-hidden="true"
                          >{{ role }}</span
                        >
                      }
                    </span>
                    <span class="text-muted block text-sm text-pretty">{{ person.status }}</span>
                    @if (person.info.note) {
                      <span class="text-lamp block text-sm text-pretty">{{
                        person.info.note
                      }}</span>
                    }
                  </span>
                </button>
                @if (
                  mayPromote(person.person) ||
                  (mayDemote() && person.person.host) ||
                  mayFollow(person.person) ||
                  removable(person.person)
                ) {
                  <div class="mb-1 flex flex-wrap gap-2 pl-15">
                    @if (mayPromote(person.person)) {
                      <ng-container
                        *ngTemplateOutlet="promoteButton; context: { $implicit: person.person }"
                      />
                    } @else if (mayDemote() && person.person.host) {
                      <button
                        type="button"
                        class="btn btn-quiet min-h-8 py-1 text-sm"
                        [attr.aria-label]="
                          'room.people.replaceOne' | translate: { name: person.name }
                        "
                        (click)="store.send({ type: 'demote', target: person.id })"
                      >
                        {{ 'room.people.replace' | translate }}
                      </button>
                    }
                    @if (mayFollow(person.person)) {
                      <ng-container
                        *ngTemplateOutlet="followButton; context: { $implicit: person.person }"
                      />
                    }
                    @if (removable(person.person); as removal) {
                      <button
                        type="button"
                        class="btn btn-quiet min-h-8 py-1 text-sm"
                        [attr.aria-label]="removal.label | translate: { name: person.name }"
                        [title]="removal.label | translate: { name: person.name }"
                        (click)="store.send({ type: removal.type, target: person.id })"
                      >
                        {{ removal.text | translate }}
                      </button>
                    }
                  </div>
                }
              </li>
            } @empty {
              <li class="text-muted px-2">{{ 'room.people.nobody' | translate }}</li>
            }
          </ul>
        </section>
        @if (gallery().length) {
          <section class="panel" aria-labelledby="people-gallery">
            <h3 id="people-gallery" class="mb-2 font-semibold">
              {{ 'room.people.gallery' | translate: { count: gallery().length } }}
            </h3>
            <ul class="space-y-3">
              @for (person of gallery(); track person.id) {
                <li>
                  <div class="flex items-center gap-3">
                    <app-avatar class="w-10 shrink-0 text-sm" [person]="person.person" />
                    <span class="min-w-0">
                      <span class="block truncate font-medium">{{ person.name }}</span>
                      <span class="text-muted block text-sm empty:hidden">{{ person.facts }}</span>
                    </span>
                  </div>
                  @if (store.isHost() && person.id !== you()) {
                    <div class="mt-1 flex flex-wrap gap-2 pl-13">
                      <button
                        type="button"
                        class="btn btn-quiet min-h-8 py-1 text-sm"
                        [attr.aria-label]="
                          (person.person.spectator ? 'room.people.hideOne' : 'room.people.showOne')
                            | translate: { name: person.name }
                        "
                        (click)="
                          store.send({
                            type: 'letSee',
                            target: person.id,
                            on: !person.person.spectator,
                          })
                        "
                      >
                        {{
                          (person.person.spectator ? 'room.people.hide' : 'room.people.show')
                            | translate
                        }}
                      </button>
                      @if (mayPromote(person.person)) {
                        <ng-container
                          *ngTemplateOutlet="promoteButton; context: { $implicit: person.person }"
                        />
                      }
                      @if (removal(person.person); as removal) {
                        <button
                          type="button"
                          class="btn btn-quiet min-h-8 py-1 text-sm"
                          [attr.aria-label]="removal.label | translate: { name: person.name }"
                          [title]="removal.label | translate: { name: person.name }"
                          (click)="store.send({ type: removal.type, target: person.id })"
                        >
                          {{ removal.text | translate }}
                        </button>
                      }
                    </div>
                  }
                </li>
              }
            </ul>
          </section>
        }
      }
    </app-menu>
    <ng-template #followButton let-person>
      <button
        type="button"
        class="btn btn-quiet min-h-8 py-1 text-sm"
        [attr.aria-pressed]="follows() === person.id"
        [attr.aria-label]="
          (follows() === person.id ? 'room.people.unfollowOne' : 'room.people.followOne')
            | translate: { name: person.name }
        "
        (click)="store.send({ type: 'follow', target: follows() === person.id ? '' : person.id })"
      >
        {{ (follows() === person.id ? 'room.people.unfollow' : 'room.people.follow') | translate }}
      </button>
    </ng-template>
    <ng-template #promoteButton let-person>
      <button
        type="button"
        class="btn btn-quiet min-h-8 py-1 text-sm"
        [attr.aria-label]="
          (store.kind()?.led ? 'room.people.makeLeaderOne' : 'room.people.makeHostOne')
            | translate: { name: person.name }
        "
        (click)="store.send({ type: 'promote', target: person.id })"
      >
        {{ (store.kind()?.led ? 'room.people.makeLeader' : 'room.people.makeHost') | translate }}
      </button>
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class People {
  protected readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  protected readonly menu = viewChild.required(Menu);

  /** The same as for the circle. */
  readonly info = input.required<(person: Person) => SeatInfo>();
  readonly selected = model<string | null>(null);

  protected readonly icon = LucideUsers;
  private readonly i18n = inject(I18n);
  protected readonly you = computed(() => this.store.state()?.you.id);

  /**
   * How a host sends somebody away: out of the room in the lobby and from the gallery,
   * and during a game with a game master a player to the gallery first, so that their
   * seat stays free with what belongs to it.
   */
  /** For hosts, apart from themselves, see removal. */
  protected removable(person: Person): ReturnType<People['removal']> {
    return this.store.isHost() && person.id !== this.you() ? this.removal(person) : undefined;
  }

  protected removal(
    person: Person,
  ): { type: 'kick' | 'stand'; label: string; text: string } | undefined {
    const stage = this.store.state()?.stage;
    if (person.host || person.free) return undefined;
    const watching = this.store.gallery().some((p) => p.id === person.id);
    if (stage === 'lobby' || watching) {
      return { type: 'kick', label: 'room.lobby.seats.removeOne', text: 'room.lobby.seats.remove' };
    }
    if (stage === 'running' && this.store.kind()?.led) {
      return {
        type: 'stand',
        label: 'room.lobby.seats.toGalleryOne',
        text: 'room.lobby.seats.toGallery',
      };
    }
    return undefined;
  }
  /** Players leave their seat in the lobby, or to somebody else during a game. */
  protected readonly canStand = computed(() => {
    const stage = this.store.state()?.stage;
    const seated = !this.store.inGallery() && !this.store.isLeader();
    return seated && (stage === 'lobby' || stage === 'running');
  });
  /** Hosts bring in a second one from the table or the gallery before the start. */
  protected readonly mayPromote = (person: Person): boolean =>
    this.store.isHost() &&
    this.store.state()?.stage === 'lobby' &&
    !person.host &&
    !person.free &&
    this.store.hosts().length < MAX_HOSTS;
  /** Whom you go along with from the gallery, see GalleryPanel. */
  protected readonly follows = computed(() => this.store.state()?.you.follows);
  /** Who sees everything from the gallery may follow a leader or a player. */
  protected readonly mayFollow = (person: Person): boolean =>
    this.store.inGallery() && this.store.seesAll() && !person.free && person.id !== this.you();
  /** And let one of two go back to playing, or be relieved. */
  protected readonly mayDemote = computed(
    () =>
      this.store.isHost() && this.store.state()?.stage === 'lobby' && this.store.hosts().length > 1,
  );
  protected readonly gallery = computed(() =>
    this.store.gallery().map((person) => {
      const facts = [
        person.spectator ? this.i18n.t('room.people.spectator') : '',
        person.asking ? this.i18n.t('room.people.asking') : '',
        person.online ? '' : this.i18n.t('room.circle.offline'),
        person.id === this.you() ? this.i18n.t('room.circle.you') : '',
      ];
      return { id: person.id, name: person.name, person, facts: facts.filter(Boolean).join(', ') };
    }),
  );

  protected readonly players = computed(() => {
    const neighbors = new Set(this.store.state()?.neighbors);
    return this.store.players().map((person) => {
      const info = this.info()(person);
      const you = person.id === this.store.state()?.you.id;
      const status = [
        ...describe(person, info, this.contacts, this.i18n),
        neighbors.has(person.id) ? this.i18n.t('room.people.neighbor') : '',
        you ? this.i18n.t('room.circle.you') : '',
      ];
      const text = status.filter(Boolean).join(', ');
      return { id: person.id, name: person.name, person, info, status: text };
    });
  });

  protected facts(person: Person): string {
    return [
      person.online ? '' : this.i18n.t('room.circle.offline'),
      person.id === this.store.state()?.you.id ? this.i18n.t('room.circle.you') : '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  protected pick(id: string): void {
    this.selected.set(id);
    this.menu().close();
  }

  protected stand(): void {
    this.store.send({ type: 'stand' });
    this.menu().close();
  }

  protected leaveLead(): void {
    this.store.send({ type: 'leaveLead' });
    this.menu().close();
  }

  protected readonly led = computed(() => !!this.store.kind()?.led);
  /** What standing up from the chair of the game master does. */
  protected readonly leaveNote = computed(() => {
    if (!this.led()) return 'room.people.leaveHost';
    if (this.store.hosts().length > 1) return 'room.people.leaveLeadShared';
    return this.store.state()?.stage === 'running'
      ? 'room.people.leaveLeadRunning'
      : 'room.people.leaveLeadLobby';
  });
}
