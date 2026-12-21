import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { LucideToolCase } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomStore } from '../../core/room-store';
import { Toggle } from '../../room/toggle';
import { Led } from './led';
import { LedCommand } from './protocol';
import { QuestionForm } from './question-form';
import { VoteControls, VoteUndo } from './vote-controls';
import { VoteSettings } from './vote-settings';
import { lastBallot } from './votes';

/**
 * The buttons that move the game forward, and behind a tool case beside the title
 * what the leaders need now and then: the vote settings and a question for everybody.
 */
@Component({
  selector: 'app-controls',
  imports: [
    LucideToolCase,
    QuestionForm,
    Toggle,
    TranslatePipe,
    VoteControls,
    VoteSettings,
    VoteUndo,
  ],
  template: `
    @if (led.state(); as state) {
      <section class="panel" aria-labelledby="controls-title">
        <div class="mb-3 flex items-center gap-2">
          <h2 id="controls-title" class="flex-1 text-lg font-semibold">
            {{ 'games.led.controls.title' | translate }}
          </h2>
          @if (led.running()) {
            <button
              type="button"
              class="btn btn-quiet min-h-9 px-2"
              aria-controls="controls-tools"
              [attr.aria-expanded]="tools()"
              [attr.aria-label]="'games.led.toolbox.title' | translate"
              [title]="'games.led.toolbox.title' | translate"
              [class.text-lamp]="tools()"
              (click)="tools.set(!tools())"
            >
              <svg lucideToolCase size="20" aria-hidden="true"></svg>
            </button>
          }
        </div>
        @if (tools() && led.running()) {
          <div
            id="controls-tools"
            class="border-line mb-3 flex flex-col gap-3 border-b pb-3"
            role="group"
            [attr.aria-label]="'games.led.toolbox.title' | translate"
          >
            <app-vote-settings />
            @if (state.phase === 'day' && !led.vote() && !led.poll()) {
              <app-question-form />
            }
          </div>
        }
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
          } @else if (led.vote() || led.poll() || led.judging()) {
            <app-vote-controls />
          } @else {
            @if (tooFew(); as few) {
              <p class="text-sm text-pretty">
                {{ 'games.led.controls.tooFew' | translate: few }}
              </p>
              <button
                type="button"
                class="btn"
                (click)="send({ type: 'judgeNomination', on: true })"
              >
                {{ 'games.led.controls.acceptAnyway' | translate }}
              </button>
              <app-vote-undo />
            }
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
            }
            <button type="button" class="btn" (click)="send({ type: 'gather' })">
              {{ 'games.led.controls.gather' | translate }}
            </button>
            <button type="button" class="btn" (click)="send({ type: 'nextPhase', from: 'day' })">
              {{ 'games.led.controls.night' | translate }}
            </button>
          }
        </div>
        @if (state.phase && hasTalks()) {
          <app-toggle
            class="mt-3"
            [text]="'games.led.controls.together' | translate"
            [hint]="'games.led.controls.togetherHint' | translate"
            [on]="state.talksLocked"
            (toggled)="send({ type: 'setTalksLocked', on: $event })"
          />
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
  /** Whether the tools are unfolded. */
  protected readonly tools = signal(false);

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
  /** The last nomination of the day, if it had too few votes; it can be accepted anyway. */
  protected readonly tooFew = computed(() => {
    const last = this.led.state()?.nominations.at(-1);
    if (!last || last.open || last.exile || last.verdict) return undefined;
    const name = this.led.player(last.target)?.name ?? this.store.name(last.target);
    return { name, votes: last.votes, needed: last.needed };
  });
  protected readonly voted = computed(() => lastBallot(this.led.state()?.polls ?? []));
  protected readonly hasTalks = computed(
    () => this.led.state()?.rules.talks || this.store.state()?.comm.privateTalk !== 'off',
  );

  protected send(command: LedCommand): void {
    this.led.send(command);
  }
}
