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
import { Player } from './protocol';

/** Who wakes up tonight, in order, plus what the leader needs to know for it. */
@Component({
  selector: 'app-night-list',
  template: `
    <section class="panel" aria-labelledby="night-title">
      <h2 id="night-title" class="panel-title">Ablauf der Nacht</h2>
      <ol class="space-y-3">
        @for (entry of entries(); track entry.person.id) {
          <li class="flex items-start gap-3">
            <input
              type="checkbox"
              class="accent-lamp mt-1 size-5 shrink-0"
              [checked]="done().has(entry.person.id)"
              [attr.aria-label]="entry.person.name + ' erledigt'"
              (change)="check(entry.person.id)"
            />
            <div class="min-w-0 flex-1">
              <p class="font-medium">
                {{ entry.role.name }}: {{ entry.person.name }}
                @if (!entry.person.alive) {
                  <span class="text-muted font-normal">({{ led.set()?.words?.dead }})</span>
                }
              </p>
              <p class="text-muted text-sm text-pretty">{{ entry.role.ability }}</p>
              @if (entry.role.hint) {
                <p class="mt-1 text-sm text-pretty">{{ entry.role.hint }}</p>
              }
            </div>
            <button
              type="button"
              class="btn text-sm"
              [attr.aria-label]="entry.person.name + ' besuchen'"
              (click)="visit(entry.person)"
            >
              Besuchen
            </button>
          </li>
        } @empty {
          <li class="text-muted">Heute Nacht wacht niemand auf.</li>
        }
      </ol>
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

  protected readonly entries = computed(() => {
    const first = this.led.state()?.round === 1;
    return this.led
      .players()
      .flatMap((person) => {
        const role = this.led.role(person.shown ?? person.role);
        const actual = this.led.role(person.role);
        const order = (first ? role?.firstNight : role?.otherNights) ?? 0;
        if (!role || !actual || order === 0) return [];
        const name = role === actual ? role.name : `${actual.name} (glaubt: ${role.name})`;
        return [{ person, order, role: { ...role, name } }];
      })
      .sort((a, b) => a.order - b.order);
  });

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

  protected visit(person: Player): void {
    if (person.space) this.store.send({ type: 'move', space: person.space });
    this.picked.emit(person.id);
  }
}
