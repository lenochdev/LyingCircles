import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { TokenChange, TokenGrid } from '../../room/token-grid';
import { Catalog } from './catalog';
import { Led } from './led';
import { Player, Role, Side } from './protocol';

/**
 * Gives a role to somebody who has joined during the game, chosen by its token.
 * They are told both the role and the side at once, so it takes a form to choose
 * them together.
 */
@Component({
  selector: 'app-newcomer',
  imports: [ReactiveFormsModule, TokenGrid, TranslatePipe],
  template: `
    <form class="grid grid-cols-2 gap-2" [formGroup]="form" (submit)="give($event)">
      <p class="text-muted col-span-2 text-sm text-pretty">
        {{ 'games.led.newcomer.joined' | translate: { name: person().name } }}
      </p>
      <fieldset class="col-span-2">
        <legend class="text-sm">{{ 'games.led.newcomer.role' | translate }}</legend>
        @for (group of groups(); track group.id) {
          <h3
            class="text-muted mt-2 mb-2 text-sm"
            [class.text-evil]="group.side === 'evil'"
            [class.text-good]="group.side === 'good'"
          >
            {{ group.name }}
          </h3>
          <app-token-grid [tokens]="group.tokens" (changed)="choose($event)" />
        }
      </fieldset>
      <label class="col-span-2 mt-2 block text-sm">
        <span class="mb-1 block">{{ 'games.led.newcomer.side' | translate }}</span>
        <select class="field" formControlName="side">
          <option value="good">{{ led.sideName('good') }}</option>
          <option value="evil">{{ led.sideName('evil') }}</option>
        </select>
      </label>
      <label class="col-span-2 flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          class="accent-lamp mt-0.5 size-4 shrink-0"
          formControlName="traveller"
        />
        <span>{{ 'games.led.newcomer.traveller' | translate }}</span>
      </label>
      <button class="btn btn-primary col-span-2" [disabled]="!role()">
        {{ 'games.led.newcomer.give' | translate }}
      </button>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class Newcomer {
  protected readonly led = inject(Led);
  protected readonly catalog = inject(Catalog);
  private readonly i18n = inject(I18n);

  readonly person = input.required<Player>();

  protected readonly more = computed(() => {
    const set = this.led.set();
    if (!set || !this.led.state()?.rules.travellers) return [];
    const present = new Set(set.roles.map((role) => role.id));
    return this.catalog.travellers().filter((role) => !present.has(role.id));
  });

  /** The role chosen for them, '' until there is one. */
  protected readonly role = signal('');

  /** The roles of the set by group, then the travellers it lacks, as tokens. */
  protected readonly groups = computed(() => {
    const chosen = this.role();
    const tokens = (roles: Role[], side?: Side) =>
      roles.map((role) => ({
        icon: role.icon,
        image: role.image?.[0],
        id: role.id,
        name: this.i18n.character(role.name),
        tone: side,
        about: this.i18n.character(role.ability),
        count: role.id === chosen ? 1 : 0,
      }));
    const groups = this.led.playable().map((group) => ({
      id: group.id,
      name: this.i18n.character(group.name),
      side: group.side,
      tokens: tokens(group.roles, group.side),
    }));
    const more = this.more();
    if (!more.length) return groups;
    const name = this.i18n.t('games.led.newcomer.more');
    return [...groups, { id: '', name, side: undefined, tokens: tokens(more) }];
  });

  protected readonly form = new FormGroup({
    side: new FormControl<Side>('good', { nonNullable: true }),
    traveller: new FormControl(true, { nonNullable: true }),
  });

  constructor() {
    let lastId: string | undefined;
    effect(() => {
      const id = this.person().id;
      if (lastId !== undefined && id !== lastId) {
        this.form.reset({ side: 'good', traveller: true });
        this.role.set('');
      }
      lastId = id;
    });
  }

  protected choose({ id, by }: TokenChange): void {
    this.role.set(by > 0 ? id : '');
  }

  protected give(event: Event): void {
    event.preventDefault();
    const role = this.role();
    const { side, traveller } = this.form.getRawValue();
    if (!role) return;
    const target = this.person().id;
    // First, so that nobody gets to see the role of somebody who does not travel.
    this.led.send({ type: 'setTraveller', target, on: traveller });
    this.led.send({ type: 'assign', target, role, side });
  }
}
