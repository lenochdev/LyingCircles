import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RoomStore } from '../../core/room-store';
import { WordspyCommand, WordspyState } from './protocol';

/** Lets hosts choose what the words are about. */
@Component({
  selector: 'app-topic-picker',
  template: `
    <section class="panel">
      <label class="block">
        <span class="panel-title block">Thema</span>
        <select class="field" #field (change)="pick(field.value)">
          <option value="" [selected]="!state()?.topic">Überraschung</option>
          @for (topic of state()?.topics; track topic) {
            <option [value]="topic" [selected]="topic === state()?.topic">{{ topic }}</option>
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
