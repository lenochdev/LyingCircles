import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  output,
} from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { Led } from './led';
import { NightMeeting } from './night-meeting';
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
  imports: [NightMeeting],
  template: `
    <section class="panel" aria-labelledby="night-title">
      <h2 id="night-title" class="panel-title">Ablauf der Nacht</h2>
      <ol class="space-y-3">
        @for (entry of entries(); track entry.id) {
          <li class="flex items-start gap-3">
            <input
              type="checkbox"
              class="accent-lamp mt-1 size-5 shrink-0"
              [checked]="done().has(entry.id)"
              [attr.aria-label]="(entry.who ?? entry.title) + ' erledigt'"
              (change)="check(entry.id)"
            />
            <div class="min-w-0 flex-1">
              <p class="font-medium">
                {{ entry.title }}{{ entry.who ? ': ' + entry.who : '' }}
                @if (entry.out) {
                  <span class="text-muted font-normal">({{ led.set()?.words?.dead }})</span>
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
                [attr.aria-label]="entry.title + (entry.awake ? ' schlafen lassen' : ' wecken')"
                (click)="led.send({ type: entry.awake ? 'sleep' : 'wake', group })"
              >
                {{ entry.awake ? 'Schlafen lassen' : 'Wecken' }}
              </button>
            } @else if (entry.player; as player) {
              <button
                type="button"
                class="btn text-sm"
                [attr.aria-label]="player.name + ' besuchen'"
                (click)="visit(player)"
              >
                Besuchen
              </button>
            }
          </li>
        } @empty {
          <li class="text-muted">Heute Nacht wacht niemand auf.</li>
        }
      </ol>
      <app-night-meeting />
      @if (visits().length) {
        <h3 class="mt-4 font-semibold">Heute in den Räumen</h3>
        <dl class="text-sm">
          @for (visit of visits(); track visit.space) {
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
  protected readonly led = inject(Led);

  readonly picked = output<string>();

  protected readonly entries = computed<Entry[]>(() =>
    [...this.steps(), ...this.alone(), ...this.together()].sort((a, b) => a.order - b.order),
  );

  protected readonly visits = computed(() =>
    Object.entries(this.led.state()?.visits ?? {}).map(([space, people]) => ({
      space: this.led.spaceName(space),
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

  protected visit(player: Player): void {
    if (player.space) this.store.send({ type: 'move', space: player.space });
    this.picked.emit(player.id);
  }

  private readonly first = computed(() => this.led.state()?.round === 1);

  private order(thing: Role | NightStep | undefined): number {
    return (this.first() ? thing?.firstNight : thing?.otherNights) ?? 0;
  }

  /** What the leader has to think of for a role tonight. */
  private hints(role: Role): string[] {
    return notes(role.hint, this.first() ? role.firstNightReminder : role.otherNightReminder);
  }

  private steps(): Entry[] {
    const players = this.led.players().filter((player) => !player.traveller).length;
    return (this.led.set()?.nightInfo ?? [])
      .filter((step) => this.order(step) > 0 && players >= (step.minPlayers ?? 0))
      .map((step) => ({
        id: 'step-' + step.id,
        order: this.order(step),
        title: step.name,
        out: false,
        texts: [],
        hints: notes(this.first() ? step.firstHint : step.otherHint),
      }));
  }

  private den(role: Role | undefined): string | undefined {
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
        title: role === actual ? role.name : `${actual.name} (glaubt: ${role.name})`,
        who: player.name,
        out: !player.alive,
        texts: [role.ability],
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
        title: group.name,
        who: members.map((player) => player.name).join(', '),
        out: false,
        texts: roles.map((role) => `${role.name}: ${role.ability}`),
        hints: roles.flatMap((role) => this.hints(role).map((hint) => `${role.name}: ${hint}`)),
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
