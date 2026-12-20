import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideSquareUserRound } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalPipe } from '../core/i18n';
import { RoomStore } from '../core/room-store';
import { writeStorage } from '../core/storage';
import { CHARACTERS, characterPicture } from './characters';
import { Menu } from './menu';

/** Where the page keeps the name for the next room, as the home page does. */
const NAME_KEY = 'lying-circles:name';

/** Your name and your character, behind a symbol in the corner. */
@Component({
  selector: 'app-profile-menu',
  imports: [LocalPipe, Menu, NgOptimizedImage, ReactiveFormsModule, TranslatePipe],
  template: `
    <app-menu
      name="profile"
      [label]="'room.profileMenu.label' | translate"
      [icon]="icon"
      [status]="store.me()?.name"
    >
      <form class="panel" (submit)="rename($event)">
        <label class="block">
          <span class="mb-1 block font-medium">{{ 'room.profileMenu.name' | translate }}</span>
          <span class="flex gap-2">
            <input
              class="field min-w-0 flex-1"
              [formControl]="name"
              maxlength="24"
              autocomplete="nickname"
              required
            />
            <button type="submit" class="btn" [disabled]="!changed()">
              {{ 'room.profileMenu.rename' | translate }}
            </button>
          </span>
        </label>
      </form>
      <fieldset class="panel">
        <legend class="font-medium">{{ 'room.profileMenu.character' | translate }}</legend>
        <p class="text-muted mb-3 text-sm text-pretty">
          {{ 'room.profileMenu.about' | translate }}
        </p>
        <div class="grid grid-cols-3 gap-2">
          @for (character of characters; track character.id) {
            <label
              class="has-checked:bg-raised has-focus-visible:outline-lamp hover:bg-raised/60 flex cursor-pointer flex-col items-center gap-1 rounded-lg p-1.5 text-center text-sm has-focus-visible:outline-2"
            >
              <input
                type="radio"
                name="character"
                class="sr-only"
                [checked]="character.id === mine()"
                (change)="choose(character.id)"
              />
              <img
                [ngSrc]="picture(character.id)"
                width="384"
                height="384"
                alt=""
                class="aspect-square w-full rounded-full border-2"
                [class]="character.id === mine() ? 'border-lamp' : 'border-transparent'"
              />
              <span>{{ character.name | local }}</span>
            </label>
          }
        </div>
      </fieldset>
    </app-menu>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileMenu {
  protected readonly store = inject(RoomStore);

  protected readonly icon = LucideSquareUserRound;
  protected readonly characters = CHARACTERS;
  protected readonly picture = characterPicture;
  protected readonly name = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(24)],
  });
  /** Your name as the server has it. */
  private readonly current = computed(() => this.store.me()?.name ?? '');
  /** What is typed, so that the button knows whether it differs. */
  private readonly typed = toSignal(this.name.valueChanges, { initialValue: '' });
  protected readonly changed = computed(() => {
    const typed = this.typed().trim();
    return !!typed && typed !== this.current();
  });
  /** Changed at once by a choice, and back if the server refuses it. */
  protected readonly mine = linkedSignal(() => {
    this.store.refused();
    return this.store.me()?.character;
  });

  constructor() {
    // Whatever the server says the name is, the field follows.
    effect(() => {
      const current = this.current();
      untracked(() => this.name.setValue(current));
    });
  }

  protected rename(event: Event): void {
    event.preventDefault();
    const name = this.name.value.trim();
    if (!name || !this.changed()) return;
    this.store.send({ type: 'rename', name });
    writeStorage(NAME_KEY, name);
  }

  protected choose(character: string): void {
    this.mine.set(character);
    this.store.send({ type: 'setCharacter', character });
  }
}
