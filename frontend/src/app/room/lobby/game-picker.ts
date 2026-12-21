import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { LucideJoystick, LucideUpload } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n, LocalPipe, Text } from '../../core/i18n';
import { Kind } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { ENGINES } from '../../games/registry';
import { Menu } from '../menu';
import { LoadedScript, ScriptImport } from './script-import';

/** The largest script or role set a host can load, in bytes. */
const MAX_SET = 200_000;

/**
 * The menu where hosts choose what to play next: one of the games, or a role set of
 * their own, which goes into a game with a game master. That game is chosen with it,
 * and the set shows as chosen in the list. A script of another game is a list of
 * roles instead: the dialog for it asks for its roles and rules as well, and makes
 * a role set of them.
 */
@Component({
  selector: 'app-game-picker',
  imports: [LocalPipe, LucideUpload, Menu, ScriptImport, TranslatePipe],
  template: `
    <app-menu name="games" [label]="'room.lobby.gamePicker.label' | translate" [icon]="icon">
      <fieldset class="panel space-y-1" aria-labelledby="games-title">
        @if (loaded(); as set) {
          <label class="bg-raised flex items-start gap-3 rounded-lg p-2">
            <input type="radio" name="game" class="accent-lamp mt-1 size-4 shrink-0" checked />
            <span class="min-w-0">
              <span class="font-medium">{{ set.name | local }}</span>
              <span class="text-muted block text-sm">{{
                'room.lobby.gamePicker.loaded' | translate
              }}</span>
            </span>
          </label>
        }
        @for (kind of kinds(); track kind.id) {
          <label
            class="hover:bg-raised flex cursor-pointer items-start gap-3 rounded-lg p-2"
            [class.bg-raised]="kind.id === chosen()"
          >
            <input
              type="radio"
              name="game"
              class="accent-lamp mt-1 size-4 shrink-0"
              [value]="kind.id"
              [checked]="kind.id === chosen()"
              (change)="pick(kind)"
            />
            <span class="min-w-0">
              <span class="font-medium">{{ kind.name | local }}</span>
              <span class="text-muted block text-sm">{{ facts(kind) }}</span>
              @if (kind.id === chosen()) {
                <span class="mt-1 block text-sm text-pretty">{{ kind.text | local }}</span>
              }
            </span>
          </label>
        }
      </fieldset>
      @if (ledKind()) {
        <label class="btn mt-3 flex w-full cursor-pointer items-center justify-center gap-2">
          <svg lucideUpload size="18" aria-hidden="true"></svg>
          {{ 'room.lobby.gamePicker.load' | translate }}
          <input
            type="file"
            accept="application/json,.json"
            class="sr-only"
            (change)="load($event)"
          />
        </label>
        <p class="text-muted mt-2 text-sm text-pretty">
          {{ 'room.lobby.gamePicker.loadAbout' | translate }}
        </p>
      }
    </app-menu>
    <app-script-import [script]="script()" (load)="apply($event)" (closed)="script.set(null)" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamePicker {
  protected readonly store = inject(RoomStore);

  protected readonly icon = LucideJoystick;
  private readonly i18n = inject(I18n);
  /** A script of another game, while its roles and rules are asked for. */
  protected readonly script = signal<LoadedScript | null>(null);

  /** A server may offer games that are newer than this page. */
  protected readonly kinds = computed(() =>
    this.store.kinds().filter((kind) => kind.engine in ENGINES),
  );
  /** The game a script or role set goes into: the one chosen, if it can take one. */
  protected readonly ledKind = computed(() => {
    const kind = this.store.kind();
    return kind?.engine === 'led' ? kind : this.kinds().find((k) => k.engine === 'led');
  });
  /** A set that was loaded rather than the one the game comes with. */
  protected readonly loaded = computed(() => {
    const kind = this.store.kind();
    const set =
      kind?.engine === 'led' ? (this.store.content() as { id: string; name: Text }) : null;
    return set && set.id !== kind?.id ? set : undefined;
  });
  /** Changed at once by a choice, and back if the server refuses it. */
  protected readonly chosen = linkedSignal(() => {
    this.store.refused();
    return this.loaded() ? undefined : this.store.kind()?.id;
  });

  protected facts(kind: Kind): string {
    const key = kind.led ? 'room.lobby.gamePicker.led' : 'room.lobby.gamePicker.free';
    return this.i18n.t(key, { min: kind.min, max: kind.max });
  }

  protected pick(kind: Kind): void {
    this.chosen.set(kind.id);
    this.store.send({ type: 'pick', game: kind.id });
  }

  protected async load(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];
    field.value = '';
    const kind = this.ledKind();
    if (!file || !kind) return;
    if (file.size > MAX_SET) return this.store.showError({ key: 'room.lobby.gamePicker.tooLarge' });
    let set: unknown;
    try {
      set = JSON.parse(await file.text());
    } catch {
      return this.store.showError({ key: 'room.lobby.gamePicker.noJson' });
    }
    if (Array.isArray(set)) {
      this.script.set({ name: file.name.replace(/\.[^.]*$/, ''), content: set });
      return;
    }
    this.apply(set);
  }

  /** Plays a role set in the game with a game master. The server validates it and reports what is wrong with it. */
  protected apply(set: unknown): void {
    const kind = this.ledKind();
    if (!kind) return;
    if (this.store.kind()?.id !== kind.id) this.store.send({ type: 'pick', game: kind.id });
    const command: { type: string; set: unknown } = { type: 'setRoleset', set };
    this.store.play(command);
  }
}
