import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SeatToken, TokenChoice } from './role-token';

/** Whose token is being set. */
export interface TokenTarget {
  name: string;
  own: boolean;
  token: SeatToken;
}

/**
 * A dialog to set the token beside somebody to one of the roles of the game. It
 * follows the token while it is open, so what is chosen is always marked.
 */
@Component({
  selector: 'app-token-picker',
  imports: [TranslatePipe],
  template: `
    <dialog
      #dialog
      class="bg-panel text-ink m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,100vw-2rem)] overflow-y-auto rounded-xl p-4 backdrop:bg-black/60"
      aria-labelledby="token-picker-title"
      (close)="closed.emit()"
    >
      @if (target(); as target) {
        <h2 id="token-picker-title" class="text-lg font-semibold text-balance">
          @if (target.own) {
            {{ 'room.tokenPicker.own' | translate }}
          } @else {
            {{ 'room.tokenPicker.title' | translate: { name: target.name } }}
          }
        </h2>
        <p class="text-muted mt-1 text-sm text-pretty">
          {{
            (target.token.shared ? 'room.tokenPicker.shared' : 'room.tokenPicker.private')
              | translate
          }}
        </p>
        @if (target.token.fixed) {
          <p class="mt-3 text-sm text-pretty">{{ target.token.fixed }}</p>
        }
        @for (group of target.token.fixed ? [] : groups(); track group.name) {
          <section class="mt-3" [attr.aria-label]="group.name || null">
            @if (group.name) {
              <h3 class="text-muted mb-1 text-sm" aria-hidden="true">{{ group.name }}</h3>
            }
            <div class="flex flex-wrap gap-2">
              @for (choice of group.choices; track choice.id) {
                <button
                  type="button"
                  class="btn aria-pressed:outline-ink aria-pressed:outline-2"
                  [class.text-good]="choice.tone === 'good'"
                  [class.text-evil]="choice.tone === 'evil'"
                  [attr.aria-pressed]="choice.id === target.token.chosen"
                  (click)="pick(choice.id)"
                >
                  {{ choice.name }}
                </button>
              }
            </div>
          </section>
        }
        @if (target.token.fields?.length) {
          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            @for (field of target.token.fields; track field.label) {
              <label class="block text-sm">
                <span class="mb-1 block">{{ field.label }}</span>
                <select
                  class="field"
                  [value]="field.chosen ?? ''"
                  (change)="field.set(value($event))"
                >
                  @if (field.none !== undefined) {
                    <option value="" [selected]="!field.chosen">{{ field.none }}</option>
                  }
                  @for (choice of field.choices; track choice.id) {
                    <option [value]="choice.id" [selected]="choice.id === field.chosen">
                      {{ choice.name }}
                    </option>
                  }
                </select>
              </label>
            }
          </div>
        }
        <div class="mt-4 flex flex-wrap gap-2">
          @if (target.token.clearable) {
            <button type="button" class="btn" (click)="pick('')">
              {{
                (target.token.noted ? 'room.tokenPicker.clear' : 'room.tokenPicker.unknown')
                  | translate
              }}
            </button>
          }
          <button type="button" class="btn btn-quiet" (click)="close()">
            {{ 'room.tokenPicker.close' | translate }}
          </button>
        </div>
      }
    </dialog>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenPicker {
  /** The token to set, or nothing while the dialog is closed. */
  readonly target = input<TokenTarget | null>(null);
  readonly choices = input<readonly TokenChoice[]>([]);
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly groups = computed(() => {
    const groups = new Map<string, TokenChoice[]>();
    for (const choice of this.choices()) {
      const group = choice.group ?? '';
      groups.set(group, [...(groups.get(group) ?? []), choice]);
    }
    return [...groups].map(([name, choices]) => ({ name, choices }));
  });

  constructor() {
    afterRenderEffect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.target() && !dialog.open) dialog.showModal();
      else if (!this.target() && dialog.open) dialog.close();
    });
  }

  /** With more to set than the role, the dialog stays open. */
  protected pick(role: string): void {
    const token = this.target()?.token;
    token?.set?.(role);
    if (!token?.fields?.length) this.close();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }
}
