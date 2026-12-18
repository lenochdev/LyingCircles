import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { Carriages } from './carriages';

/** Lets the leader of a carriage decide who leaves it. */
@Component({
  selector: 'app-choose-panel',
  imports: [TranslatePipe],
  template: `
    @if (waiting()) {
      <section class="panel" aria-labelledby="choose-title">
        <h2 id="choose-title" class="panel-title">{{ title() }}</h2>
        <fieldset aria-labelledby="choose-title">
          @for (person of game.companions(); track person.id) {
            <label class="flex min-h-10 items-center gap-3">
              <input
                type="checkbox"
                class="accent-lamp size-5 shrink-0"
                [checked]="chosen().has(person.id)"
                [disabled]="!chosen().has(person.id) && full()"
                (change)="toggle(person.id)"
              />
              <span>{{ person.name }}</span>
            </label>
          }
        </fieldset>
        <button
          type="button"
          class="btn btn-primary mt-3 w-full"
          [disabled]="!full()"
          (click)="send()"
        >
          {{ 'games.carriages.choosePanel.send' | translate }}
        </button>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChoosePanel {
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);
  private readonly i18n = inject(I18n);

  /** The panel is created anew for every exchange, so this starts empty. */
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly waiting = computed(() =>
    this.store.state()?.waiting?.includes(this.game.me()),
  );
  protected readonly full = computed(() => this.chosen().size === this.game.state()?.hostages);
  protected readonly title = computed(() => {
    const count = this.game.state()?.hostages ?? 0;
    return count === 1
      ? this.i18n.t('games.carriages.choosePanel.one')
      : this.i18n.t('games.carriages.choosePanel.many', { count });
  });

  protected toggle(id: string): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected send(): void {
    this.game.send({ type: 'choose', targets: [...this.chosen()] });
  }
}
