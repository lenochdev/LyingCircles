import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SeatToken, TokenChoice } from './role-token';

interface Target {
  name: string;
  own: boolean;
  token: SeatToken;
}

/** A dialog to set the token beside somebody to one of the roles of the game. */
@Component({
  selector: 'app-token-picker',
  imports: [TranslatePipe],
  template: `
    <dialog
      #dialog
      class="bg-panel text-ink m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,100vw-2rem)] overflow-y-auto rounded-xl p-4 backdrop:bg-black/60"
      aria-labelledby="token-picker-title"
      (close)="target.set(null)"
    >
      <h2 id="token-picker-title" class="text-lg font-semibold text-balance">
        @if (target()?.own) {
          {{ 'room.tokenPicker.own' | translate }}
        } @else {
          {{ 'room.tokenPicker.title' | translate: { name: target()?.name ?? '' } }}
        }
      </h2>
      <p class="text-muted mt-1 text-sm text-pretty">
        {{ 'room.tokenPicker.private' | translate }}
      </p>
      @for (group of groups(); track group.name) {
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
                [attr.aria-pressed]="choice.id === target()?.token?.chosen"
                (click)="pick(choice.id)"
              >
                {{ choice.name }}
              </button>
            }
          </div>
        </section>
      }
      <div class="mt-4 flex flex-wrap gap-2">
        @if (target()?.token?.chosen) {
          <button type="button" class="btn" (click)="pick('')">
            {{ 'room.tokenPicker.clear' | translate }}
          </button>
        }
        <button type="button" class="btn btn-quiet" (click)="close()">
          {{ 'room.tokenPicker.close' | translate }}
        </button>
      </div>
    </dialog>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenPicker {
  readonly choices = input<readonly TokenChoice[]>([]);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly target = signal<Target | null>(null);
  protected readonly groups = computed(() => {
    const groups = new Map<string, TokenChoice[]>();
    for (const choice of this.choices()) {
      const group = choice.group ?? '';
      groups.set(group, [...(groups.get(group) ?? []), choice]);
    }
    return [...groups].map(([name, choices]) => ({ name, choices }));
  });

  open(name: string, own: boolean, token: SeatToken): void {
    this.target.set({ name, own, token });
    this.dialog().nativeElement.showModal();
  }

  protected pick(role: string): void {
    this.target()?.token.set?.(role);
    this.close();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}
