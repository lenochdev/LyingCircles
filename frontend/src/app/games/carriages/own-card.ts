import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { SecretCard } from '../../room/secret-card';
import { Carriages } from './carriages';
import { Card } from './protocol';

/** The own card, and who has seen it. */
@Component({
  selector: 'app-own-card',
  imports: [SecretCard],
  template: `
    @if (game.state()?.card; as card) {
      <app-secret-card title="Deine Karte">
        <p class="mt-1 text-2xl font-bold">{{ game.cardName(card) }}</p>
        @if (card.role === 'courier' || card.role === 'igniter') {
          <p [class.text-good]="card.team === 'escort'" [class.text-evil]="card.team === 'sparks'">
            {{ card.team === 'escort' ? 'Geleit' : 'Funken' }}
          </p>
        }
        <p class="mt-2 text-pretty">{{ goal(card) }}</p>
        @if (shown(); as shown) {
          <p class="text-muted mt-2 text-sm text-pretty">Gesehen von: {{ shown }}</p>
        }
      </app-secret-card>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnCard {
  private readonly store = inject(RoomStore);
  protected readonly game = inject(Carriages);

  protected readonly shown = computed(() =>
    Object.entries(this.game.state()?.shown ?? {})
      .map(([id, full]) => this.store.name(id) + (full ? '' : ' (nur Team)'))
      .join(', '),
  );

  protected goal(card: Card): string {
    switch (card.role) {
      case 'courier':
        return 'Sitz am Ende nicht im selben Waggon wie der Zündler.';
      case 'igniter':
        return 'Sitz am Ende im selben Waggon wie die Kurierin.';
      case 'stowaway':
        return 'Du gehörst zu niemandem. Du gewinnst, wenn du am Ende bei der Kurierin sitzt.';
    }
    return card.team === 'escort'
      ? 'Sorge dafür, dass Kurierin und Zündler am Ende getrennt sitzen.'
      : 'Sorge dafür, dass Kurierin und Zündler am Ende zusammensitzen.';
  }
}
