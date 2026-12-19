import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../../core/room-store';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { LedCommand } from './protocol';
import { VoteControls } from './vote-controls';
import { VoteSpeed } from './vote-speed';
import { lastBallot } from './votes';

/** The buttons that move the game forward. */
@Component({
  selector: 'app-controls',
  imports: [Toggle, TranslatePipe, VoteControls, VoteSpeed],
  template: `
    @if (led.state(); as state) {
      <section class="panel" aria-labelledby="controls-title">
        <h2 id="controls-title" class="panel-title">
          {{ 'games.led.controls.title' | translate }}
        </h2>
        @for (person of newcomers(); track person.id) {
          <p class="mb-3 flex items-center gap-2">
            <span class="min-w-0 flex-1 text-pretty">{{
              'games.led.controls.noRole' | translate: { name: person.name }
            }}</span>
            <button type="button" class="btn text-sm" (click)="picked.emit(person.id)">
              {{ 'games.led.controls.pickRole' | translate }}
            </button>
          </p>
        }
        <div class="grid gap-2">
          @if (led.unveiling()) {
            <p class="text-muted text-sm text-pretty">
              {{
                'games.led.controls.unveilHint'
                  | translate: { side: led.sideName(state.winner ?? 'good') }
              }}
            </p>
            <button type="button" class="btn btn-primary" (click)="send({ type: 'unveil' })">
              {{ 'games.led.controls.unveilAll' | translate }}
            </button>
            <ul class="mt-1 space-y-1">
              @for (person of covered(); track person.id) {
                <li class="flex min-h-10 items-center gap-2">
                  <span class="min-w-0 flex-1 truncate"
                    >{{ person.name }}
                    <span class="text-muted text-sm">{{ led.roleName(person.role) }}</span></span
                  >
                  <button
                    type="button"
                    class="btn text-sm"
                    [attr.aria-label]="
                      'games.led.controls.unveilOne' | translate: { name: person.name }
                    "
                    (click)="send({ type: 'unveil', target: person.id })"
                  >
                    {{ 'games.led.controls.unveil' | translate }}
                  </button>
                </li>
              }
            </ul>
          } @else if (!state.phase) {
            <button type="button" class="btn btn-primary" (click)="store.send({ type: 'reset' })">
              {{ 'games.led.controls.lobby' | translate }}
            </button>
          } @else if (state.phase === 'night') {
            <button
              type="button"
              class="btn btn-primary"
              (click)="send({ type: 'nextPhase', from: 'night' })"
            >
              {{ 'games.led.controls.morning' | translate }}
            </button>
            <p class="text-muted text-sm text-pretty">
              {{ 'games.led.controls.nightNote' | translate }}
            </p>
          } @else if (led.vote() || led.poll()) {
            <app-vote-controls />
          } @else {
            @if (exile(); as person) {
              <button
                type="button"
                class="btn btn-primary"
                (click)="send({ type: 'exile', target: person.id })"
              >
                {{ 'games.led.controls.exile' | translate: { name: person.name } }}
              </button>
            }
            @if (condemned(); as person) {
              <button
                type="button"
                class="btn btn-primary"
                (click)="send({ type: 'execute', target: person.id })"
              >
                {{
                  led.withWord('games.led.controls.banish', 'banish', led.words()?.banish ?? '', {
                    name: person.name,
                  })
                }}
              </button>
              <!-- Game masters stay anyway. -->
              @if (person.alive && led.player(person.id)) {
                <button
                  type="button"
                  class="btn"
                  (click)="send({ type: 'execute', target: person.id, survives: true })"
                >
                  {{
                    led.withWord(
                      'games.led.controls.banishStay',
                      'banish',
                      led.words()?.banish ?? '',
                      {
                        name: person.name,
                      }
                    )
                  }}
                </button>
              }
            }
            @if (state.rules.vote === 'ballot') {
              <button type="button" class="btn" (click)="send({ type: 'openPoll' })">
                {{
                  (voted() ? 'games.led.controls.again' : 'games.led.controls.openPoll') | translate
                }}
              </button>
            } @else {
              <button
                type="button"
                class="btn"
                (click)="send({ type: 'openNominations', on: !state.nominationsOpen })"
              >
                {{
                  (state.nominationsOpen
                    ? 'games.led.controls.closeNominations'
                    : 'games.led.controls.openNominations'
                  ) | translate
                }}
              </button>
            }
            <button type="button" class="btn" (click)="send({ type: 'gather' })">
              {{ 'games.led.controls.gather' | translate }}
            </button>
            <button type="button" class="btn" (click)="send({ type: 'nextPhase', from: 'day' })">
              {{ 'games.led.controls.night' | translate }}
            </button>
          }
        </div>
        @if (state.phase && led.byNomination() && state.rules.clockwise) {
          <app-vote-speed class="mt-3" />
        }
        @if (state.phase && hasTalks()) {
          <app-toggle
            class="mt-3"
            [text]="'games.led.controls.together' | translate"
            [hint]="'games.led.controls.togetherHint' | translate"
            [on]="state.talksLocked"
            (toggled)="send({ type: 'setTalksLocked', on: $event })"
          />
        }
        @if (state.phase && led.set()) {
          <details class="mt-3">
            <summary class="text-muted">{{ 'games.led.controls.end' | translate }}</summary>
            <div class="mt-2 grid grid-cols-2 gap-2">
              <button type="button" class="btn" (click)="send({ type: 'end', side: 'good' })">
                {{ 'games.led.controls.wins' | translate: { side: led.sideName('good') } }}
              </button>
              <button type="button" class="btn" (click)="send({ type: 'end', side: 'evil' })">
                {{ 'games.led.controls.wins' | translate: { side: led.sideName('evil') } }}
              </button>
            </div>
          </details>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Controls {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);

  /** The id of a person who needs the attention of the leaders. */
  readonly picked = output<string>();

  protected readonly newcomers = computed(() =>
    this.led.running() ? this.led.players().filter((person) => !person.role) : [],
  );
  /** Whose role is still covered after the end. */
  protected readonly covered = computed(() => {
    const unveiled = new Set(this.led.state()?.unveiled);
    return this.led.unveiling()
      ? this.led.players().filter((person) => person.role && !unveiled.has(person.id))
      : [];
  });
  /** Who is to be banished and was not yet. */
  protected readonly condemned = computed(() => {
    const state = this.led.state();
    const done = state?.executed?.includes(state.candidate ?? '');
    return done ? undefined : this.led.nominee(state?.candidate);
  });
  /** Whose exile was just decided. */
  protected readonly exile = computed(() => {
    const last = this.led.state()?.nominations.at(-1);
    if (!last?.exile || last.votes < last.needed) return undefined;
    const person = this.led.player(last.target);
    return person?.alive && person.traveller ? person : undefined;
  });
  protected readonly voted = computed(() => lastBallot(this.led.state()?.polls ?? []));
  protected readonly hasTalks = computed(
    () => this.led.state()?.rules.talks || this.store.state()?.comm.privateTalk !== 'off',
  );

  protected send(command: LedCommand): void {
    this.led.send(command);
  }
}
