import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { RoomStore } from '../core/room-store';

/** Starts and ends games that the server leads. Goes in the foot of the settings. */
@Component({
  selector: 'app-host-panel',
  imports: [TranslatePipe],
  template: `
    @switch (store.state()?.stage) {
      @case ('lobby') {
        <p class="text-muted mb-2 text-sm text-pretty empty:hidden">{{ problem() }}</p>
        <button
          type="button"
          class="btn btn-primary w-full"
          popovertarget="settings"
          popovertargetaction="hide"
          [disabled]="!!problem()"
          (click)="store.send({ type: 'start' })"
        >
          {{ 'room.hostPanel.start' | translate }}
        </button>
      }
      @case ('running') {
        <details>
          <summary class="text-muted">{{ 'room.hostPanel.abort' | translate }}</summary>
          <p class="text-muted my-2 text-sm text-pretty">
            {{ 'room.hostPanel.abortHint' | translate }}
          </p>
          <button type="button" class="btn w-full" (click)="store.send({ type: 'reset' })">
            {{ 'room.hostPanel.abortNow' | translate }}
          </button>
        </details>
      }
      @case ('ended') {
        <p class="text-muted mb-2 text-sm text-pretty empty:hidden">{{ problem() }}</p>
        <div class="flex flex-col gap-2">
          <button
            type="button"
            class="btn btn-primary"
            popovertarget="settings"
            popovertargetaction="hide"
            [disabled]="!!problem()"
            (click)="again()"
          >
            {{ 'room.hostPanel.again' | translate }}
          </button>
          <button type="button" class="btn" (click)="store.send({ type: 'reset' })">
            {{ 'room.hostPanel.back' | translate }}
          </button>
        </div>
      }
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostPanel {
  protected readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  /** Why the game cannot start yet. */
  protected readonly problem = computed(() => {
    const kind = this.store.kind();
    const players = this.store.players().filter((p) => !p.free).length;
    if (!kind) return '';
    if (players < kind.min) return this.i18n.t('room.hostPanel.tooFew', { players, min: kind.min });
    if (players > kind.max)
      return this.i18n.t('room.hostPanel.tooMany', { players, max: kind.max });
    return '';
  });

  protected again(): void {
    this.store.send({ type: 'reset' });
    this.store.send({ type: 'start' });
  }
}
