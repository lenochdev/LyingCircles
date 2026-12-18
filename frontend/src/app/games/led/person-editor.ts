import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { TalkButton } from '../../room/contact/talk-button';
import { isWide } from '../../room/wide';
import { Led, upperFirst } from './led';
import { Markers } from './markers';
import { Newcomer } from './newcomer';
import { PersonKnowledge } from './person-knowledge';
import { PersonRole } from './person-role';
import { PersonVotes } from './person-votes';
import { CHAMBER_PREFIX, Player } from './protocol';

/** What the leader can do with one player. */
@Component({
  selector: 'app-person-editor',
  imports: [Markers, Newcomer, PersonKnowledge, PersonRole, PersonVotes, TalkButton, TranslatePipe],
  template: `
    <section class="panel space-y-4" aria-labelledby="person-title">
      <div class="flex items-center justify-between gap-2">
        <h2 id="person-title" class="truncate text-lg font-semibold">{{ person().name }}</h2>
        <button type="button" class="btn btn-quiet text-sm" (click)="closed.emit()">
          {{ 'common.close' | translate }}
        </button>
      </div>

      @if (running()) {
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn" (click)="toggleAlive()">
            {{ person().alive ? led.words()?.kill : led.words()?.revive }}
          </button>
          <button type="button" class="btn" [disabled]="isHere()" (click)="visit()">
            {{ 'games.led.personEditor.visit' | translate }}
          </button>
          @if (canJudge()) {
            @if (!person().traveller) {
              <button
                type="button"
                class="btn col-span-2"
                (click)="led.send({ type: 'execute', target: person().id })"
              >
                {{ banish() }}
              </button>
            } @else {
              @if (led.byNomination()) {
                <button
                  type="button"
                  class="btn"
                  (click)="led.send({ type: 'callExile', target: person().id })"
                >
                  {{ 'games.led.personEditor.callExile' | translate }}
                </button>
              }
              <button
                type="button"
                class="btn"
                (click)="led.send({ type: 'exile', target: person().id })"
              >
                {{ 'games.led.personEditor.exile' | translate }}
              </button>
            }
          }
        </div>
      }
      <app-talk-button [person]="person()" />

      @if (running() && !person().role) {
        <app-newcomer [person]="person()" />
      }
      <div class="grid grid-cols-2 gap-2">
        @if (!running() || person().role) {
          <app-person-role [person]="person()" />
        }
        @if (running()) {
          <label class="block text-sm">
            <span class="mb-1 block">{{ 'games.led.personEditor.room' | translate }}</span>
            <select class="field" (change)="move($event)">
              @for (space of spaces(); track space.id) {
                <option [value]="space.id" [selected]="space.id === person().space">
                  {{ space.name }}
                </option>
              }
            </select>
          </label>
          <label class="block text-sm">
            <span class="mb-1 block">{{ 'games.led.personEditor.swap' | translate }}</span>
            <select class="field" (change)="swap($event)">
              <option value="" selected>{{ 'games.led.personEditor.with' | translate }}</option>
              @for (other of others(); track other.id) {
                <option [value]="other.id">{{ other.name }}</option>
              }
            </select>
          </label>
        }
      </div>
      @if (led.roleName(person().given); as given) {
        <p class="text-muted text-sm text-pretty">
          {{ 'games.led.personEditor.given' | translate: { name: person().name, role: given } }}
        </p>
      }

      <div>
        <h3 class="mb-2 font-medium">{{ 'games.led.personEditor.markers' | translate }}</h3>
        <app-markers [target]="person().id" [markers]="person().markers ?? []" />
      </div>
      <div class="flex flex-col gap-3">
        <app-person-knowledge [person]="person()" />
        @if (running()) {
          <app-person-votes [person]="person()" />
        }
      </div>

      @if (running()) {
        @if (person().traveller) {
          <details>
            <summary class="text-muted">{{ 'games.led.personEditor.remove' | translate }}</summary>
            <p class="text-muted my-2 text-sm text-pretty">
              {{ 'games.led.personEditor.leaves' | translate: { name: person().name } }}
            </p>
            <button
              type="button"
              class="btn w-full"
              (click)="led.send({ type: 'removeTraveller', target: person().id })"
            >
              {{ 'games.led.personEditor.removeName' | translate: { name: person().name } }}
            </button>
          </details>
        }
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonEditor {
  private readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  readonly person = input.required<Player>();
  readonly closed = output<void>();
  private readonly id = computed(() => this.person().id);

  protected readonly running = this.led.running;
  /** A button, so it starts with a capital letter in every language. */
  protected readonly banish = computed(() =>
    upperFirst(
      this.i18n.t('games.led.personEditor.banish', { banish: this.led.words()?.banish ?? '' }),
    ),
  );
  protected readonly isHere = computed(() => this.person().space === this.store.state()?.you.space);
  /** Whether the person could be sent away right now. */
  protected readonly canJudge = computed(
    () =>
      this.led.state()?.phase === 'day' &&
      !this.led.vote() &&
      !this.led.poll() &&
      this.person().alive,
  );
  protected readonly others = computed(() =>
    this.led.players().filter((p) => p.id !== this.person().id),
  );
  /** The spaces the person can be sent to, with their names in the language of the page. */
  protected readonly spaces = computed(() => [
    ...(this.store.state()?.spaces ?? [])
      .filter((space) => !space.private || space.id === this.person().space)
      .map((space) => ({ id: space.id, name: this.i18n.local(space.name) })),
    ...this.led.players().map(({ id }) => {
      const chamber = CHAMBER_PREFIX + id;
      return { id: chamber, name: this.led.spaceName(chamber) };
    }),
  ]);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // On wide screens, the circle stays in view while the column with this scrolls.
    afterRenderEffect(() => {
      if (this.id() && isWide()) element.scrollIntoView({ block: 'start' });
    });
  }

  protected toggleAlive(): void {
    this.led.send({ type: 'setAlive', target: this.person().id, on: !this.person().alive });
  }

  protected visit(): void {
    const space = this.person().space;
    if (space) this.store.send({ type: 'move', space });
  }

  protected move(event: Event): void {
    this.led.send({ type: 'movePlayer', target: this.person().id, space: value(event) });
  }

  protected swap(event: Event): void {
    const other = value(event);
    (event.target as HTMLSelectElement).value = '';
    if (other) this.store.send({ type: 'swapSeats', target: this.person().id, other });
  }
}

function value(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}
