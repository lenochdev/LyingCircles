import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideMinus } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoleToken, TokenFace, Tone } from './role-token';

/** A role to choose in a TokenGrid, as often as max allows. */
export interface GridToken extends TokenFace {
  id: string;
  name: string;
  tone?: Tone;
  /** What the role does, shown when pointing at it. */
  about?: string;
  /** How often it is chosen. */
  count: number;
  /** How often it can be chosen at most; once if missing. */
  max?: number;
}

/** How often a role is to be chosen more, or with a negative number less. */
export interface TokenChange {
  id: string;
  by: number;
}

/**
 * Roles as tokens to choose from, as they lie in the circle: a chosen one lights up,
 * the others stay faint. One that can be chosen several times counts up with every
 * click, shows how often it is chosen, and has a button to count down.
 */
@Component({
  selector: 'app-token-grid',
  imports: [LucideMinus, RoleToken, TranslatePipe],
  template: `
    <ul class="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-3">
      @for (item of tokens(); track item.id) {
        <li class="relative">
          @if ((item.max ?? 1) > 1) {
            <button
              type="button"
              class="token-choice"
              [class.token-chosen]="item.count > 0"
              [disabled]="item.count >= (item.max ?? 1)"
              [title]="item.about ?? ''"
              [attr.aria-label]="
                'room.tokenGrid.more' | translate: { name: item.name, count: item.count }
              "
              (click)="changed.emit({ id: item.id, by: 1 })"
            >
              <app-role-token
                class="w-full"
                [token]="{ name: item.name, tone: item.tone, icon: item.icon, image: item.image }"
              />
            </button>
            @if (item.count > 0) {
              <span class="token-count" aria-hidden="true">{{ item.count }}</span>
              <button
                type="button"
                class="token-fewer"
                [attr.aria-label]="'room.tokenGrid.fewer' | translate: { name: item.name }"
                (click)="changed.emit({ id: item.id, by: -1 })"
              >
                <svg lucideMinus size="14" aria-hidden="true"></svg>
              </button>
            }
          } @else {
            <button
              type="button"
              class="token-choice"
              [class.token-chosen]="item.count > 0"
              [title]="item.about ?? ''"
              [attr.aria-label]="item.name"
              [attr.aria-pressed]="item.count > 0"
              (click)="changed.emit({ id: item.id, by: item.count > 0 ? -1 : 1 })"
            >
              <app-role-token
                class="w-full"
                [token]="{ name: item.name, tone: item.tone, icon: item.icon, image: item.image }"
              />
            </button>
          }
        </li>
      }
    </ul>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenGrid {
  readonly tokens = input.required<readonly GridToken[]>();
  readonly changed = output<TokenChange>();
}
