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
import { isWide } from '../../room/wide';
import { Led, upperFirst } from './led';
import { Newcomer } from './newcomer';
import { PersonVotes } from './person-votes';
import { CHAMBER_PREFIX, Player } from './protocol';

/** What the leader can do with one player. */
@Component({
  selector: 'app-person-editor',
  imports: [Newcomer, PersonVotes, TranslatePipe],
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
          <button type="button" class="btn col-span-2" (click)="toggleAlive()">
            {{ person().alive ? led.words()?.kill : led.words()?.revive }}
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
        @if (mayShowNotes() || mayShowRole()) {
          <div class="grid grid-cols-2 gap-2">
            @if (mayShowNotes()) {
              <button
                type="button"
                class="btn"
                [attr.aria-pressed]="!!person().grimoire"
                (click)="
                  led.send({ type: 'setGrimoire', target: person().id, on: !person().grimoire })
                "
              >
                {{
                  (person().grimoire
                    ? 'games.led.personEditor.hideNotes'
                    : 'games.led.personEditor.showNotes'
                  ) | translate
                }}
              </button>
            }
            @if (mayShowRole()) {
              <button
                type="button"
                class="btn"
                [attr.aria-pressed]="!!person().revealed"
                (click)="
                  led.send({ type: 'setRevealed', target: person().id, on: !person().revealed })
                "
              >
                {{
                  (person().revealed
                    ? 'games.led.personEditor.hideRole'
                    : 'games.led.personEditor.reveal'
                  ) | translate
                }}
              </button>
            }
            <p class="text-muted col-span-2 text-sm text-pretty">
              @if (mayShowNotes()) {
                {{ 'games.led.personEditor.notesHint' | translate: { name: person().name } }}
              }
              @if (mayShowRole()) {
                {{ 'games.led.personEditor.roleHint' | translate }}
              }
            </p>
          </div>
        }
      }

      @if (running() && !person().role) {
        <app-newcomer [person]="person()" />
      }
      @if (running()) {
        <div class="grid grid-cols-2 gap-2">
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
        </div>
      }
      @if (led.roleName(person().given); as given) {
        <p class="text-muted text-sm text-pretty">
          {{ 'games.led.personEditor.given' | translate: { name: person().name, role: given } }}
        </p>
      }

      @if (running()) {
        <app-person-votes [person]="person()" />
        @if (person().traveller) {
          <details>
            <summary class="text-muted">{{ 'games.led.personEditor.remove' | translate }}</summary>
            <p class="text-muted my-2 text-sm text-pretty">
              {{ 'games.led.personEditor.leaves' | translate: { name: person().name } }}
            </p>
            <button
              type="button"
              class="btn w-full"
              [disabled]="!!led.vote() || !!led.poll()"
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
  /** What the house rules let the leaders do, and what is to be taken back. */
  protected readonly mayShowNotes = computed(
    () => !!this.led.state()?.rules.showNotes || !!this.person().grimoire,
  );
  protected readonly mayShowRole = computed(
    () => !!this.led.state()?.rules.showRoles || !!this.person().revealed,
  );
  /** A button, so it starts with a capital letter in every language. */
  protected readonly banish = computed(() =>
    upperFirst(
      this.i18n.t('games.led.personEditor.banish', { banish: this.led.words()?.banish ?? '' }),
    ),
  );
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
