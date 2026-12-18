import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export interface Entry {
  id: string;
  name: string;
  unread: number;
}

/** Conversations to choose from, with the number of new messages. */
@Component({
  selector: 'app-conversation-list',
  imports: [TranslatePipe],
  template: `
    @if (entries().length) {
      <ul
        class="-m-1 flex max-h-27 flex-wrap gap-2 overflow-y-auto p-1"
        [attr.aria-label]="'room.contact.conversationList.list' | translate"
      >
        @for (entry of entries(); track entry.id) {
          <li>
            <button
              type="button"
              class="btn min-h-8 py-1 text-sm"
              [class.outline-2]="entry.id === selected()"
              [attr.aria-pressed]="entry.id === selected()"
              (click)="picked.emit(entry.id)"
            >
              {{ entry.name }}
              @if (entry.unread) {
                <span class="bg-lamp text-night rounded-full px-2 font-bold">
                  {{ entry.unread
                  }}<span class="sr-only">
                    {{ 'room.contact.conversationList.new' | translate }}</span
                  >
                </span>
              }
            </button>
          </li>
        }
      </ul>
    }
  `,
  host: { class: 'block shrink-0 empty:hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationList {
  readonly entries = input.required<Entry[]>();
  readonly selected = input<string | null>(null);
  readonly picked = output<string>();
}
