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
import { I18n, CharacterPipe } from '../../core/i18n';
import { Herald } from '../../room/board';
import { Menu } from '../../room/menu';
import { RoleToken } from '../../room/role-token';
import { Led } from './led';

/**
 * What changes the rules for everybody, in a menu on the left edge that everybody
 * sees as long as there is any, spectators included: the global roles in play and the
 * modifiers of the app. Some global roles switch on a modifier, which is then shown with
 * them. When one comes or goes, the board says so in the middle of the circle.
 * Game masters choose them in the house rules, and only there.
 */
@Component({
  selector: 'app-modifiers',
  imports: [CharacterPipe, Menu, RoleToken, TranslatePipe],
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
        @for (role of globals(); track role.id) {
          <section class="panel" [attr.aria-labelledby]="'global-' + role.id">
            <div class="flex items-center gap-3">
              <app-role-token class="size-10 shrink-0" aria-hidden="true" [token]="role.token" />
              <h3 class="font-semibold" [id]="'global-' + role.id">{{ role.name | character }}</h3>
            </div>
            <!-- What it does says which modifiers it brings. -->
            <p class="mt-2 text-sm text-pretty">{{ role.ability | character }}</p>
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
          </section>
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Modifiers {
  private readonly i18n = inject(I18n);
  protected readonly led = inject(Led);

  protected readonly icon = LucideWandSparkles;
  protected readonly globals = computed(() =>
    this.led.globals().map((role) => ({
      ...role,
      token: { ...this.led.look(role), name: this.i18n.character(role.name) },
    })),
  );
  protected readonly count = computed(
    () => this.led.globals().length + this.led.ownModifiers().length,
  );

  constructor() {
    const herald = inject(Herald);
    // Not when the page has just been loaded: only a change is news. A global role that
    // switches on a modifier is the news, not the modifier.
    let before: { globals: readonly string[]; modifiers: readonly string[] } | undefined;
    effect(() => {
      const state = this.led.state();
      if (!state) return;
      const now = { globals: state.globals ?? [], modifiers: state.modifiers ?? [] };
      const was = before;
      before = now;
      if (!was) return;
      const added = (now: readonly string[], was: readonly string[]) =>
        now.find((id) => !was.includes(id));
      const globalOn = added(now.globals, was.globals);
      const globalOff = added(was.globals, now.globals);
      const on = added(now.modifiers, was.modifiers);
      const off = added(was.modifiers, now.modifiers);
      const say = (key: string, name: string) =>
        untracked(() =>
          herald.say({
            icon: this.icon,
            text: this.i18n.t(`games.led.modifiers.${key}`, { name }),
          }),
        );
      const changed = globalOn ?? globalOff;
      if (changed) {
        const role = untracked(() => this.led.role(changed));
        say(globalOn ? 'globalOn' : 'globalOff', role ? this.i18n.character(role.name) : changed);
        return;
      }
      const id = on ?? off;
      if (id) say(on ? 'switchedOn' : 'switchedOff', this.i18n.t(`games.led.modifiers.${id}.name`));
    });
  }
}
