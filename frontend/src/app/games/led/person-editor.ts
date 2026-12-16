import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RoomStore } from '../../core/room-store';
import { TalkButton } from '../../room/contact/talk-button';
import { Led } from './led';
import { CHAMBER_PREFIX, Marker, Player } from './protocol';
import { Thread } from './thread';

/** What the leader can do with one player. */
@Component({
  selector: 'app-person-editor',
  imports: [ReactiveFormsModule, TalkButton, Thread],
  template: `
    <section class="panel space-y-4" aria-labelledby="person-title">
      <div class="flex items-center justify-between gap-2">
        <h2 id="person-title" class="truncate text-lg font-semibold">{{ person().name }}</h2>
        <button type="button" class="btn btn-quiet text-sm" (click)="closed.emit()">
          Schließen
        </button>
      </div>

      @if (running()) {
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn" (click)="toggleAlive()">
            {{ person().alive ? led.set()?.words?.kill : led.set()?.words?.revive }}
          </button>
          <button type="button" class="btn" [disabled]="isHere()" (click)="visit()">
            Besuchen
          </button>
        </div>
      }
      <app-talk-button [person]="person()" />

      <div class="grid grid-cols-2 gap-2">
        <label class="block text-sm">
          <span class="mb-1 block">Rolle</span>
          <select class="field" (change)="assign($event, 'role')">
            <option value="" disabled [selected]="!person().role">Keine</option>
            @for (role of roles(); track role.id) {
              <option [value]="role.id" [selected]="role.id === person().role">
                {{ role.name }}
              </option>
            }
          </select>
        </label>
        <label class="block text-sm">
          <span class="mb-1 block">Hält sich für</span>
          <select class="field" [disabled]="!person().role" (change)="assign($event, 'shown')">
            <option value="" [selected]="!person().shown">Wie links</option>
            @for (role of roles(); track role.id) {
              <option [value]="role.id" [selected]="role.id === person().shown">
                {{ role.name }}
              </option>
            }
          </select>
        </label>
        @if (running()) {
          <label class="block text-sm">
            <span class="mb-1 block">Raum</span>
            <select class="field" (change)="move($event)">
              @for (space of spaces(); track space.id) {
                <option [value]="space.id" [selected]="space.id === person().space">
                  {{ space.name }}
                </option>
              }
            </select>
          </label>
          <label class="block text-sm">
            <span class="mb-1 block">Platz tauschen</span>
            <select class="field" (change)="swap($event)">
              <option value="" selected>Mit …</option>
              @for (other of others(); track other.id) {
                <option [value]="other.id">{{ other.name }}</option>
              }
            </select>
          </label>
        }
      </div>
      @if (led.role(person().given); as given) {
        <p class="text-muted text-sm text-pretty">
          {{ person().name }} hat „{{ given.name }}“ bekommen. Was du hier änderst, bleibt bei der
          Spielleitung.
        </p>
      }

      <div>
        <h3 class="mb-2 font-medium">Marker</h3>
        <ul class="mb-2 flex flex-wrap gap-2 empty:hidden">
          @for (marker of person().markers; track $index) {
            <li>
              <button
                type="button"
                class="btn min-h-8 py-1 text-sm"
                [attr.aria-label]="'Marker ' + label(marker) + ' entfernen'"
                (click)="removeMarker(marker)"
              >
                {{ label(marker) }} <span aria-hidden="true">×</span>
              </button>
            </li>
          }
        </ul>
        <form class="flex gap-2" (submit)="addMarker($event)">
          <input
            class="field"
            [formControl]="marker"
            maxlength="40"
            autocomplete="off"
            aria-label="Neuer Marker"
            placeholder="z. B. Fähigkeit benutzt"
          />
          <button class="btn">Setzen</button>
        </form>
      </div>

      @if (running()) {
        <div>
          <h3 class="mb-2 font-medium">Nachrichten</h3>
          <app-thread [target]="person().id" />
        </div>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonEditor {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  readonly person = input.required<Player>();
  readonly closed = output<void>();

  protected readonly marker = new FormControl('', { nonNullable: true });
  protected readonly roles = computed(() => this.led.set()?.roles ?? []);
  protected readonly running = this.led.running;
  protected readonly isHere = computed(() => this.person().space === this.store.state()?.you.space);
  protected readonly others = computed(() =>
    this.led.players().filter((p) => p.id !== this.person().id),
  );
  protected readonly spaces = computed(() => [
    ...(this.store.state()?.spaces ?? []).filter(
      (space) => !space.private || space.id === this.person().space,
    ),
    ...this.led.players().map(({ id }) => {
      const chamber = CHAMBER_PREFIX + id;
      return { id: chamber, name: this.led.spaceName(chamber) };
    }),
  ]);

  protected toggleAlive(): void {
    this.led.send({ type: 'setAlive', target: this.person().id, on: !this.person().alive });
  }

  protected visit(): void {
    const space = this.person().space;
    if (space) this.store.send({ type: 'move', space });
  }

  protected assign(event: Event, field: 'role' | 'shown'): void {
    const { id, role = '', shown = '' } = this.person();
    this.led.send({ type: 'assign', target: id, role, shown, [field]: value(event) });
  }

  protected move(event: Event): void {
    this.led.send({ type: 'movePlayer', target: this.person().id, space: value(event) });
  }

  protected swap(event: Event): void {
    const other = value(event);
    (event.target as HTMLSelectElement).value = '';
    if (other) this.store.send({ type: 'swapSeats', target: this.person().id, other });
  }

  protected addMarker(event: Event): void {
    event.preventDefault();
    const text = this.marker.value.trim();
    if (!text) return;
    this.led.send({ type: 'addMarker', target: this.person().id, text });
    this.marker.reset();
  }

  protected removeMarker(marker: Marker): void {
    this.led.send({ type: 'removeMarker', target: this.person().id, ...marker });
  }

  protected label(marker: Marker): string {
    const role = this.led.role(marker.role);
    return role ? `${role.name}: ${marker.text}` : marker.text;
  }
}

function value(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}
