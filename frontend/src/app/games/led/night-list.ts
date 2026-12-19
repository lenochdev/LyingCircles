import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, Text } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Contacts } from '../../room/contact/contacts';
import { Led } from './led';
import { DEN_PREFIX, NightStep, Player, Role } from './protocol';

/** Somebody who wakes up alone, a group that does so together, or something else to do. */
interface Entry {
  id: string;
  order: number;
  title: string;
  /** Missing if it is not about anybody. */
  who?: string;
  /** Set if the person is already out of the game. */
  out: boolean;
  texts: string[];
  hints: string[];
  player?: Player;
  group?: string;
  awake?: boolean;
}

/** Who wakes up tonight, in order, plus what the leader needs to know for it. */
@Component({
  selector: 'app-night-list',
  imports: [TranslatePipe],
  template: `
    <section class="panel" aria-labelledby="night-title">
      <h2 id="night-title" class="panel-title">{{ 'games.led.nightList.title' | translate }}</h2>
      <ol class="space-y-3">
        @for (entry of entries(); track entry.id) {
          <li class="flex items-start gap-3">
            <input
              type="checkbox"
              class="accent-lamp mt-1 size-5 shrink-0"
              [checked]="done().has(entry.id)"
              [attr.aria-label]="
                'games.led.nightList.done' | translate: { what: entry.who ?? entry.title }
              "
              (change)="check(entry.id)"
            />
            <div class="min-w-0 flex-1">
              <p class="font-medium">
                {{ entry.title }}{{ entry.who ? ': ' + entry.who : '' }}
                @if (entry.out) {
                  <span class="text-muted font-normal">({{ led.words()?.dead }})</span>
                }
              </p>
              @for (text of entry.texts; track $index) {
                <p class="text-muted text-sm text-pretty">{{ text }}</p>
              }
              @for (hint of entry.hints; track $index) {
                <p class="mt-1 text-sm text-pretty">{{ hint }}</p>
              }
            </div>
            @if (entry.group; as group) {
              <button
                type="button"
                class="btn text-sm"
                [attr.aria-label]="
                  (entry.awake ? 'games.led.nightList.sleepFor' : 'games.led.nightList.wakeFor')
                    | translate: { what: entry.title }
                "
                (click)="led.send({ type: entry.awake ? 'sleep' : 'wake', group })"
              >
                {{
                  (entry.awake ? 'games.led.nightList.sleep' : 'games.led.nightList.wake')
                    | translate
                }}
              </button>
            } @else if (entry.player; as player) {
              <button
                type="button"
                class="btn text-sm"
                [disabled]="talk(player) !== 'talk'"
                [attr.aria-label]="'games.led.nightList.talkFor' | translate: { name: player.name }"
                (click)="ask(player)"
              >
                {{ 'games.led.nightList.' + talk(player) | translate }}
              </button>
            }
          </li>
        } @empty {
          <li class="text-muted">{{ 'games.led.nightList.nobody' | translate }}</li>
        }
      </ol>
      @if (visits().length) {
        <h3 class="mt-4 font-semibold">{{ 'games.led.nightList.rooms' | translate }}</h3>
        <dl class="text-sm">
          @for (visit of visits(); track visit.id) {
            <div class="mt-1">
              <dt class="inline font-medium">{{ visit.space }}:</dt>
              <dd class="text-muted inline">{{ visit.people }}</dd>
            </div>
          }
        </dl>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NightList {
  private readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  readonly picked = output<string>();

  protected readonly entries = computed<Entry[]>(() =>
    [...this.steps(), ...this.alone(), ...this.together()].sort((a, b) => a.order - b.order),
  );

  protected readonly visits = computed(() =>
    Object.entries(this.led.state()?.visits ?? {}).map(([space, people]) => ({
      id: space,
      space:
        this.led.spaceName(space) ||
        (space.startsWith('talk-') ? this.i18n.t('server.table.privateTalk') : space),
      people: people.map((id) => this.store.name(id)).join(', '),
    })),
  );

  /** Starts empty every night. */
  protected readonly done = linkedSignal<number | undefined, ReadonlySet<string>>({
    source: () => this.led.state()?.round,
    computation: () => new Set(),
  });

  protected check(id: string): void {
    this.done.update((done) => {
      const next = new Set(done);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Whether you can ask the player to talk, have done so, or talk already. */
  protected talk(player: Player): 'talk' | 'asked' | 'talking' {
    const relation = this.contacts.relation(player.id);
    return relation === 'talking' ? 'talking' : relation === 'invited' ? 'asked' : 'talk';
  }

  /** Asks the player to talk alone, or agrees if they asked first. */
  protected ask(player: Player): void {
    const asked = this.contacts.relation(player.id) === 'invites you';
    this.store.send({ type: asked ? 'acceptTalk' : 'inviteTalk', target: player.id });
    this.picked.emit(player.id);
  }

  private readonly first = computed(() => this.led.state()?.round === 1);

  private order(thing: Role | NightStep | undefined): number {
    return (this.first() ? thing?.firstNight : thing?.otherNights) ?? 0;
  }

  private local(text: Text | undefined): string {
    return this.i18n.local(text);
  }

  /** What the leader has to think of for a role tonight. */
  private hints(role: Role): string[] {
    const reminder = this.first() ? role.firstNightReminder : role.otherNightReminder;
    return notes(this.local(role.hint), this.local(reminder));
  }

  private steps(): Entry[] {
    const players = this.led.players().filter((player) => !player.traveller).length;
    return (this.led.set()?.nightInfo ?? [])
      .filter((step) => this.order(step) > 0 && players >= (step.minPlayers ?? 0))
      .map((step) => ({
        id: 'step-' + step.id,
        order: this.order(step),
        title: this.local(step.name),
        out: false,
        texts: [],
        hints: notes(this.local(this.first() ? step.firstHint : step.otherHint)),
      }));
  }

  private den(role: Role | undefined): Text | undefined {
    return this.led.set()?.groups.find((group) => group.id === role?.group)?.den;
  }

  private alone(): Entry[] {
    return this.led.players().flatMap((player) => {
      const role = this.led.role(player.shown ?? player.role);
      const actual = this.led.role(player.role);
      const order = this.order(role);
      if (!role || !actual || order === 0 || this.den(actual)) return [];
      return {
        id: player.id,
        order,
        title:
          role === actual
            ? this.local(role.name)
            : this.i18n.t('games.led.nightList.believes', {
                actual: this.local(actual.name),
                shown: this.local(role.name),
              }),
        who: player.name,
        out: !player.alive,
        texts: [this.local(role.ability)],
        hints: this.hints(role),
        player,
      };
    });
  }

  private together(): Entry[] {
    const groups = this.led.set()?.groups.filter((group) => group.den) ?? [];
    return groups.flatMap((group) => {
      const members = this.led
        .players()
        .filter((player) => player.alive && this.led.role(player.role)?.group === group.id);
      const roles = [...new Set(members.map((player) => this.led.role(player.role)))].filter(
        (role) => role !== undefined,
      );
      const order = Math.min(...roles.map((role) => this.order(role)).filter(Boolean));
      if (!Number.isFinite(order)) return [];
      return {
        id: DEN_PREFIX + group.id,
        order,
        title: this.local(group.name),
        who: members.map((player) => player.name).join(', '),
        out: false,
        texts: roles.map((role) => `${this.local(role.name)}: ${this.local(role.ability)}`),
        hints: roles.flatMap((role) =>
          this.hints(role).map((hint) => `${this.local(role.name)}: ${hint}`),
        ),
        group: group.id,
        awake: members.some((player) => player.space === DEN_PREFIX + group.id),
      };
    });
  }
}

/** Leaves out what is missing, and the signs scripts have for bold text and for markers. */
function notes(...texts: (string | undefined)[]): string[] {
  return texts.flatMap((text) => (text ? text.replace(/\*|:reminder:/g, '').trim() : []));
}
