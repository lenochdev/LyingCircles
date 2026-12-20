import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Carriages } from './carriages';
import { Card } from './protocol';

/** The own card, and who has seen it. */
@Component({
  selector: 'app-own-card',
  imports: [SecretCard, TranslatePipe],
  template: `
    @if (game.state()?.card; as card) {
      <app-secret-card [title]="'games.carriages.ownCard.title' | translate">
        <p class="mt-1 text-2xl font-bold">{{ game.cardName(card) }}</p>
        @if (card.role === 'courier' || card.role === 'igniter') {
          <p [class.text-good]="card.team === 'escort'" [class.text-evil]="card.team === 'sparks'">
            {{ game.teamName(card.team) }}
          </p>
        }
        <p class="mt-2 text-pretty">{{ goal(card) }}</p>
        @if (shown(); as shown) {
          <p class="text-muted mt-2 text-sm text-pretty">
            {{ 'games.carriages.ownCard.seenBy' | translate: { names: shown } }}
          </p>
        }
      </app-secret-card>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnCard {
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  private readonly i18n = inject(I18n);
  protected readonly shown = computed(() =>
    Object.entries(this.game.state()?.shown ?? {})
      .map(([id, full]) => {
        const name = this.store.name(id);
        return full ? name : this.i18n.t('games.carriages.carriages.teamOnly', { name });
      })
      .join(', '),
  );

  protected goal(card: Card): string {
    switch (card.role) {
      case 'courier':
        return this.i18n.t('games.carriages.ownCard.courier');
      case 'igniter':
        return this.i18n.t('games.carriages.ownCard.igniter');
      case 'stowaway':
        return this.i18n.t('games.carriages.ownCard.stowaway');
    }
    return this.i18n.t(
      card.team === 'escort' ? 'games.carriages.ownCard.escort' : 'games.carriages.ownCard.sparks',
    );
  }
}
