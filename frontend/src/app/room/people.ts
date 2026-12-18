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
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Avatar } from './avatar';
import { SeatInfo, describe } from './circle';
import { Contacts } from './contact/contacts';
import { InviteLink } from './invite-link';
import { Menu } from './menu';

/** Everybody at the table in a list and the way to invite more, behind a symbol in the corner. */
@Component({
  selector: 'app-people',
  imports: [Avatar, InviteLink, Menu, TranslatePipe],
  template: `
    <app-menu name="people" [label]="'room.people.label' | translate" [icon]="icon">
      @if (menu().open()) {
        <section class="panel" aria-labelledby="people-invite">
          <h3 id="people-invite" class="mb-2 font-semibold">
            {{ 'room.people.invite' | translate }}
          </h3>
          @if (joinable()) {
            <app-invite-link />
          } @else {
            <p class="text-muted text-sm text-pretty">{{ 'room.people.closed' | translate }}</p>
          }
        </section>
        @if (store.leaders().length) {
          <section class="panel" aria-labelledby="people-leaders">
            <h3 id="people-leaders" class="mb-2 font-semibold">
              {{ 'room.people.leaders' | translate }}
            </h3>
            <ul class="space-y-2">
              @for (person of store.leaders(); track person.id) {
                <li class="flex items-center gap-3">
                  <app-avatar class="w-10 shrink-0 text-sm" [person]="person" />
                  <span class="min-w-0">
                    <span class="block truncate font-medium">{{ person.name }}</span>
                    <span class="text-muted block text-sm empty:hidden">{{ facts(person) }}</span>
                  </span>
                </li>
              }
            </ul>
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
                      @if (person.info.label) {
                        <span
                          class="shrink-0 text-sm"
                          [class.text-evil]="person.info.tone === 'evil'"
                          [class.text-good]="person.info.tone === 'good'"
                          >{{ person.info.label }}</span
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
              </li>
            } @empty {
              <li class="text-muted px-2">{{ 'room.people.nobody' | translate }}</li>
            }
          </ul>
        </section>
      }
    </app-menu>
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
  /** Older servers do not say so during a game. */
  protected readonly joinable = computed(() => {
    const state = this.store.state();
    return state?.stage === 'lobby' || state?.joinable;
  });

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
}
