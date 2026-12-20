import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { MAX_PEOPLE } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { nameList } from './contact/conversations';

/**
 * For those in the gallery: how they get a seat, and the wish to see everything.
 * Whoever may see everything can follow a leader or a player into every talk and
 * room, and listen in where they like, see the rooms menu; nobody hears or sees
 * them there. For hosts: who wishes to see everything.
 */
@Component({
  selector: 'app-gallery-panel',
  imports: [ReactiveFormsModule, TranslatePipe],
  template: `
    @if (store.inGallery()) {
      <section class="panel" aria-labelledby="gallery-title">
        <h2 id="gallery-title" class="panel-title">{{ 'room.gallery.title' | translate }}</h2>
        <p class="text-pretty">{{ 'room.gallery.you' | translate }}</p>
        <p class="text-muted mt-2 text-sm text-pretty">{{ hint() | translate }}</p>
        @if (canJoin()) {
          <button type="button" class="btn btn-primary mt-3 w-full" (click)="join()">
            {{ 'room.gallery.joinButton' | translate }}
          </button>
        }
        @if (store.state()?.you?.listens) {
          <p class="text-muted mt-2 text-sm text-pretty">
            {{ 'room.gallery.listening' | translate }}
          </p>
        }
        @if (me()?.spectator) {
          <div class="border-line/40 mt-3 border-t pt-3">
            @if (followed(); as person) {
              <p class="text-pretty" role="status">
                {{ 'room.gallery.following' | translate: { name: person.name } }}
              </p>
              <p class="text-muted mt-1 text-sm text-pretty empty:hidden">{{ where() }}</p>
              <button
                type="button"
                class="btn mt-2 w-full"
                (click)="store.send({ type: 'follow', target: '' })"
              >
                {{ 'room.gallery.unfollow' | translate }}
              </button>
            } @else {
              @if (where(); as where) {
                <p class="text-pretty" role="status">{{ where }}</p>
                <button type="button" class="btn mt-2 w-full" (click)="back()">
                  {{ 'room.gallery.back' | translate }}
                </button>
              }
              <form class="mt-2" (submit)="follow($event)">
                <label class="text-muted mb-1 block text-sm text-pretty" for="follow-whom">
                  {{ 'room.gallery.followNote' | translate }}
                </label>
                <div class="flex gap-2">
                  <select id="follow-whom" class="field min-w-0 flex-1" [formControl]="whom">
                    <option value="">{{ 'room.gallery.choose' | translate }}</option>
                    @for (person of followable(); track person.id) {
                      <option [value]="person.id">{{ person.name }}</option>
                    }
                  </select>
                  <button class="btn">{{ 'room.gallery.follow' | translate }}</button>
                </div>
              </form>
            }
          </div>
        }
        <!-- Only hosts take back that you see everything: whoever knows it all must not sit down. -->
        @if (me(); as me) {
          @if (me.asking) {
            <p class="mt-3 text-sm text-pretty" role="status">
              {{ 'room.gallery.asking' | translate }}
            </p>
            <button
              type="button"
              class="btn mt-2 w-full"
              (click)="store.send({ type: 'askToSee', on: false })"
            >
              {{ 'room.gallery.withdraw' | translate }}
            </button>
          } @else if (!me.spectator) {
            <p class="text-muted mt-3 text-sm text-pretty">
              {{ 'room.gallery.askNote' | translate }}
            </p>
            <button
              type="button"
              class="btn mt-2 w-full"
              (click)="store.send({ type: 'askToSee', on: true })"
            >
              {{ 'room.gallery.ask' | translate }}
            </button>
          }
        }
      </section>
    }
    @if (store.isHost() && asking().length) {
      <section class="panel" aria-labelledby="gallery-requests">
        <h2 id="gallery-requests" class="panel-title">
          {{ 'room.gallery.requests' | translate }}
        </h2>
        <p class="text-muted text-sm text-pretty">{{ 'room.gallery.requestsNote' | translate }}</p>
        @for (person of asking(); track person.id) {
          <p class="mt-3 text-pretty">
            {{ 'room.gallery.wants' | translate: { name: person.name } }}
          </p>
          <div class="mt-1 flex gap-2">
            <button
              type="button"
              class="btn btn-primary flex-1"
              [attr.aria-label]="'room.gallery.allowOne' | translate: { name: person.name }"
              (click)="store.send({ type: 'letSee', target: person.id, on: true })"
            >
              {{ 'room.gallery.allow' | translate }}
            </button>
            <button
              type="button"
              class="btn flex-1"
              [attr.aria-label]="'room.gallery.declineOne' | translate: { name: person.name }"
              (click)="store.send({ type: 'letSee', target: person.id, on: false })"
            >
              {{ 'room.gallery.decline' | translate }}
            </button>
          </div>
        }
      </section>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryPanel {
  protected readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  protected readonly me = this.store.me;
  protected readonly asking = computed(() => this.store.gallery().filter((p) => p.asking));
  private readonly stage = computed(() => this.store.state()?.stage);
  private readonly you = computed(() => this.store.state()?.you);
  /** Whether the running game still takes people on a seat of their own, and has room. */
  protected readonly canJoin = computed(
    () =>
      this.stage() === 'running' &&
      !!this.store.state()?.joinable &&
      !this.me()?.spectator &&
      !this.you()?.sawAll &&
      !this.you()?.ownSeat &&
      !this.store.freeSeats().length &&
      this.store.seats().length < MAX_PEOPLE,
  );
  protected readonly hint = computed(() => {
    const free = this.store.seats().some((seat) => seat === undefined || seat.free);
    switch (this.stage()) {
      case 'lobby':
        if (this.me()?.spectator) return 'room.gallery.seesAllLobby';
        return free ? 'room.gallery.lobbyFree' : 'room.gallery.lobbyFull';
      case 'running':
        if (this.me()?.spectator) return 'room.gallery.seesAll';
        if (this.you()?.sawAll) return 'room.gallery.sawAll';
        if (this.you()?.ownSeat) {
          const own = this.store.freeSeats().some((p) => p.id === this.you()?.ownSeat);
          return own ? 'room.gallery.ownSeat' : 'room.gallery.ownSeatTaken';
        }
        if (this.store.freeSeats().length) return 'room.gallery.takeOver';
        return this.canJoin() ? 'room.gallery.join' : 'room.gallery.wait';
      default:
        return 'room.gallery.ended';
    }
  });

  protected readonly whom = new FormControl('', { nonNullable: true });
  /** The leaders and players, whom you can follow. */
  protected readonly followable = computed(() =>
    [...this.store.leaders(), ...this.store.players()].filter((p) => !p.free),
  );
  protected readonly followed = computed(() => {
    const id = this.you()?.follows;
    return id ? this.store.person(id) : undefined;
  });
  /** Where you listen in, if it is not the first room, where the gallery is. */
  protected readonly where = computed(() => {
    const state = this.store.state();
    const here = state?.you.space;
    if (!state || !here || here === state.spaces[0]?.id) return '';
    const talk = state.talks?.find((t) => t.space === here);
    if (talk) {
      const names = nameList(
        talk.peers.map((id) => this.store.name(id)),
        this.i18n.lang(),
      );
      return this.i18n.t('room.gallery.inTalk', { names });
    }
    const space = state.spaces.find((s) => s.id === here);
    return this.i18n.t('room.gallery.inRoom', { name: this.i18n.local(space?.name) });
  });

  protected join(): void {
    this.store.send({ type: 'sit', seat: 0 });
  }

  protected follow(event: Event): void {
    event.preventDefault();
    if (!this.whom.value) return;
    this.store.send({ type: 'follow', target: this.whom.value });
    this.whom.reset();
  }

  /** Back to the first room, where the rest of the gallery is. */
  protected back(): void {
    const first = this.store.state()?.spaces[0]?.id;
    if (first) this.store.send({ type: 'move', space: first });
  }
}
