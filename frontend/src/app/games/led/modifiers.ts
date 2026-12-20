import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { LucideWandSparkles } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Herald } from '../../room/board';
import { Menu } from '../../room/menu';
import { RoleToken } from '../../room/role-token';
import { Led } from './led';

/**
 * What changes the rules for everybody, in a menu on the left edge that everybody
 * sees as long as there is any, spectators included: the Fabled in play and the
 * modifiers of the app. Some Fabled switch on a modifier, which is then shown with
 * them. When one comes or goes, the board says so in the middle of the circle.
 * Game masters choose them in the house rules, and take them away there or here.
 */
@Component({
  selector: 'app-modifiers',
  imports: [LocalPipe, Menu, RoleToken, TranslatePipe],
  template: `
    @if (count()) {
      <app-menu
        name="modifiers"
        edge="left"
        [label]="'games.led.modifiers.title' | translate"
        [icon]="icon"
        [badge]="count()"
      >
        <p class="text-muted text-sm text-pretty">
          {{ 'games.led.modifiers.about' | translate }}
        </p>
        @for (role of fabled(); track role.id) {
          <section class="panel" [attr.aria-labelledby]="'fabled-' + role.id">
            <div class="flex items-center gap-3">
              <app-role-token class="size-10 shrink-0" aria-hidden="true" [token]="role.token" />
              <h3 class="font-semibold" [id]="'fabled-' + role.id">{{ role.name | local }}</h3>
            </div>
            <p class="mt-2 text-sm text-pretty">{{ role.ability | local }}</p>
            @for (id of role.modifiers ?? []; track id) {
              <p class="text-lamp mt-2 text-sm text-pretty">
                {{
                  'games.led.modifiers.by'
                    | translate: { name: ('games.led.modifiers.' + id + '.name' | translate) }
                }}
                {{ 'games.led.modifiers.' + id + '.about' | translate }}
              </p>
            }
            @if (leads()) {
              <button
                type="button"
                class="btn mt-3 w-full"
                (click)="led.send({ type: 'removeFabled', role: role.id })"
              >
                {{ 'games.led.modifiers.off' | translate }}
              </button>
            }
          </section>
        }
        @for (id of led.ownModifiers(); track id) {
          <section class="panel" [attr.aria-labelledby]="'modifier-' + id">
            <h3 class="font-semibold" [id]="'modifier-' + id">
              {{ 'games.led.modifiers.' + id + '.name' | translate }}
            </h3>
            <p class="mt-1 text-sm text-pretty">
              {{ 'games.led.modifiers.' + id + '.about' | translate }}
            </p>
            @if (leads() && lobby()) {
              <button
                type="button"
                class="btn mt-3 w-full"
                [disabled]="id === 'byHand' && changed()"
                (click)="led.send({ type: 'setModifier', modifier: id, on: false })"
              >
                {{ 'games.led.modifiers.off' | translate }}
              </button>
              @if (id === 'byHand' && changed()) {
                <p class="text-muted mt-2 text-sm text-pretty">
                  {{ 'games.led.modifiers.changed' | translate }}
                </p>
              }
            }
          </section>
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Modifiers {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);
  protected readonly led = inject(Led);

  protected readonly icon = LucideWandSparkles;
  protected readonly fabled = computed(() =>
    this.led.fabled().map((role) => ({
      ...role,
      token: { ...this.led.look(role), name: this.i18n.local(role.name) },
    })),
  );
  protected readonly count = computed(
    () => this.led.fabled().length + this.led.ownModifiers().length,
  );
  protected readonly leads = computed(
    () => this.store.isLeader() && this.store.state()?.stage !== 'ended',
  );
  /** Modifiers of the app are about the setup, so they change before the start. */
  protected readonly lobby = computed(() => this.store.state()?.stage === 'lobby');
  /** A role was changed by hand, which keeps that modifier on until the next deal. */
  protected readonly changed = computed(() => !!this.led.state()?.changedByHand);

  constructor() {
    const herald = inject(Herald);
    // Not when the page has just been loaded: only a change is news. A Fabled that
    // switches on a modifier is the news, not the modifier.
    let before: { fabled: readonly string[]; modifiers: readonly string[] } | undefined;
    effect(() => {
      const state = this.led.state();
      if (!state) return;
      const now = { fabled: state.fabled ?? [], modifiers: state.modifiers ?? [] };
      const was = before;
      before = now;
      if (!was) return;
      const added = (now: readonly string[], was: readonly string[]) =>
        now.find((id) => !was.includes(id));
      const fabledOn = added(now.fabled, was.fabled);
      const fabledOff = added(was.fabled, now.fabled);
      const on = added(now.modifiers, was.modifiers);
      const off = added(was.modifiers, now.modifiers);
      const say = (key: string, name: string) =>
        untracked(() =>
          herald.say({
            icon: this.icon,
            text: this.i18n.t(`games.led.modifiers.${key}`, { name }),
          }),
        );
      const fabled = fabledOn ?? fabledOff;
      if (fabled) {
        const role = untracked(() => this.led.role(fabled));
        say(fabledOn ? 'fabledOn' : 'fabledOff', role ? this.i18n.local(role.name) : fabled);
        return;
      }
      const id = on ?? off;
      if (id) say(on ? 'switchedOn' : 'switchedOff', this.i18n.t(`games.led.modifiers.${id}.name`));
    });
  }
}
