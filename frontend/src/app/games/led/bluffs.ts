import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { LucideVenetianMask } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Menu } from '../../room/menu';
import { TokenChange, TokenGrid } from '../../room/token-grid';
import { Led } from './led';

/**
 * The roles somebody takes for not in play, in a menu on the left edge, if the
 * house rules have it. Like the tokens in the circle, everybody notes them for
 * themselves: the game masters one list together, for those who need something to
 * pretend, and each player their own, such as what the game masters told them.
 * Nobody else sees a player's list, unless looking at their screen.
 */
@Component({
  selector: 'app-bluffs',
  imports: [LocalPipe, Menu, TokenGrid, TranslatePipe],
  template: `
    @if (shown()) {
      <app-menu
        name="bluffs"
        edge="left"
        [label]="'games.led.bluffs.title' | translate"
        [icon]="icon"
        [badge]="store.covered() ? undefined : led.bluffs().length || undefined"
      >
        @if (store.covered()) {
          <p class="text-muted text-sm text-pretty">
            {{ 'games.led.bluffs.covered' | translate }}
          </p>
        } @else {
          @if (names(); as names) {
            <p class="font-medium text-pretty">{{ names }}</p>
          }
          <p class="text-muted mt-2 text-sm text-pretty">
            {{ (leads() ? 'games.led.bluffs.about' : 'games.led.bluffs.aboutOwn') | translate }}
          </p>
          @for (group of groups(); track group.id) {
            <h3
              class="mt-3 mb-2 text-sm font-semibold"
              [class.text-evil]="group.side === 'evil'"
              [class.text-good]="group.side === 'good'"
            >
              {{ group.name | local }}
            </h3>
            <app-token-grid [tokens]="group.tokens" (changed)="toggle($event)" />
          }
          @if (leads()) {
            <button
              type="button"
              class="btn mt-4 w-full"
              [disabled]="free().length < 3"
              (click)="draw()"
            >
              {{ 'games.led.bluffs.draw' | translate }}
            </button>
          }
        }
      </app-menu>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bluffs {
  protected readonly store = inject(RoomStore);
  protected readonly led = inject(Led);
  private readonly i18n = inject(I18n);
  protected readonly icon = LucideVenetianMask;

  protected readonly leads = this.store.isLeader;
  /** Game masters prepare theirs before the start, players note theirs during the game. */
  protected readonly shown = computed(() => {
    if (!this.led.state()?.rules.bluffs) return false;
    const stage = this.store.state()?.stage;
    if (this.leads()) return stage !== 'ended';
    return stage === 'running' && !this.store.inGallery();
  });

  protected readonly names = computed(() =>
    this.led
      .bluffs()
      .map((role) => this.i18n.local(role.name))
      .join(', '),
  );
  /** What is chosen, ahead of the server while the clicks come fast, unless it refuses. */
  private readonly ids = linkedSignal(() => {
    this.store.refused();
    return this.led.bluffs().map((role) => role.id);
  });
  /** The roles of the set by group, as tokens that are chosen if they are bluffs. */
  protected readonly groups = computed(() => {
    const chosen = new Set(this.ids());
    return this.led
      .playable()
      .filter((group) => !group.kind)
      .map((group) => ({
        ...group,
        tokens: group.roles.map((role) => ({
          ...this.led.look(role),
          id: role.id,
          name: this.i18n.local(role.name),
          tone: group.side,
          about: this.i18n.local(role.ability),
          count: chosen.has(role.id) ? 1 : 0,
        })),
      }));
  });
  /** Good roles nobody has, which only the game masters know. */
  protected readonly free = computed(() => {
    const used = new Set(this.led.players().map((p) => p.role));
    return this.led
      .playable()
      .filter((group) => group.side === 'good' && !group.kind)
      .flatMap((group) => group.roles)
      .filter((role) => !used.has(role.id))
      .map((role) => role.id);
  });

  protected toggle({ id, by }: TokenChange): void {
    this.save(by > 0 ? [...this.ids(), id] : this.ids().filter((other) => other !== id));
  }

  protected draw(): void {
    const pool = [...this.free()];
    const pick = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    this.save([pick(), pick(), pick()]);
  }

  private save(roles: string[]): void {
    this.ids.set(roles);
    this.led.send({ type: this.leads() ? 'setBluffs' : 'setOwnBluffs', roles });
  }
}
