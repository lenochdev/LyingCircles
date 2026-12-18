import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalPipe } from '../../core/i18n';
import { RoomStore } from '../../core/room-store';
import { WordspyCommand, WordspyState } from './protocol';

/** Lets hosts choose what the words are about. */
@Component({
  selector: 'app-topic-picker',
  imports: [LocalPipe, TranslatePipe],
  template: `
    <section class="panel">
      <label class="block">
        <span class="panel-title block">{{ 'games.wordspy.topicPicker.topic' | translate }}</span>
        <select class="field" #field (change)="pick(field.value)">
          <option value="" [selected]="!state()?.topic">
            {{ 'games.wordspy.topicPicker.any' | translate }}
          </option>
          @for (topic of state()?.topics; track topic.id) {
            <option [value]="topic.id" [selected]="topic.id === state()?.topic">
              {{ topic.name | local }}
            </option>
          }
        </select>
      </label>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopicPicker {
  private readonly store = inject(RoomStore);

  protected readonly state = computed(() => this.store.game<WordspyState>('wordspy'));

  protected pick(topic: string): void {
    const command: WordspyCommand = { type: 'setTopic', topic };
    this.store.play(command);
  }
}
