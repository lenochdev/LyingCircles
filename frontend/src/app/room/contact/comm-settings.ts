import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n';
import { ChatScope, Comm, CommWhen, TalkMode } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { Toggle } from '../toggle';

type Options<T extends string> = readonly (readonly [value: T, text: string])[];

const SCOPE_TEXT = {
  none: 'room.contact.commSettings.scopes.none',
  neighbors: 'room.contact.commSettings.scopes.neighbors',
  anyone: 'room.contact.commSettings.scopes.anyone',
} satisfies Record<ChatScope, string>;

const MODE_TEXT = {
  off: 'room.contact.commSettings.modes.off',
  invite: 'room.contact.commSettings.modes.invite',
  direct: 'room.contact.commSettings.modes.direct',
} satisfies Record<TalkMode, string>;

const WHEN_TEXT = {
  always: 'room.contact.commSettings.when.always',
  day: 'room.contact.commSettings.when.day',
  free: 'room.contact.commSettings.when.free',
  never: 'room.contact.commSettings.when.never',
} satisfies Record<CommWhen, string>;

const SCOPES: readonly ChatScope[] = ['none', 'neighbors', 'anyone'];
const MODES: readonly TalkMode[] = ['off', 'invite', 'direct'];
const DAYTIME: readonly CommWhen[] = ['day', 'free'];
const ALWAYS: readonly CommWhen[] = ['always', ...DAYTIME];
const SOMETIMES: readonly CommWhen[] = [...ALWAYS, 'never'];

/** Lets hosts choose who can write to and talk with whom. */
@Component({
  selector: 'app-comm-settings',
  imports: [Toggle, TranslatePipe],
  template: `
    @if (fields(); as fields) {
      <details class="panel">
        <summary class="text-lg font-semibold">
          {{ 'room.contact.commSettings.title' | translate }}
          <span class="text-muted block text-sm font-normal text-pretty">{{ summary() }}</span>
        </summary>
        @for (field of fields; track field.key) {
          <label class="mt-3 block text-sm">
            <span class="mb-1 block">{{ field.label }}</span>
            <select class="field" (change)="choose(field.key, $event)">
              @for (option of field.options; track option[0]) {
                <option [value]="option[0]" [selected]="option[0] === field.value">
                  {{ option[1] }}
                </option>
              }
            </select>
            @if (field.hint) {
              <span class="text-muted mt-1 block text-pretty">{{ field.hint }}</span>
            }
          </label>
        }
        @for (box of boxes(); track box.key) {
          <app-toggle
            class="mt-3"
            [text]="box.text"
            [hint]="box.hint"
            [on]="box.on"
            (toggled)="toggle(box.key)"
          />
        }
      </details>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommSettings {
  private readonly store = inject(RoomStore);
  private readonly i18n = inject(I18n);

  /**
   * Changed right away, so that the next change does not undo one that is on its way,
   * and back to the state of the server if it refuses one.
   */
  private readonly comm = linkedSignal(() => {
    this.store.refused();
    return this.store.state()?.comm;
  });
  /** Only led games know day and night, and somebody to write to. */
  private readonly led = computed(() => this.store.kind()?.led ?? false);
  private readonly chats = computed(() => this.comm()?.playerChat !== 'none');
  private readonly talks = computed(() => this.comm()?.privateTalk !== 'off');

  protected readonly fields = computed(() => {
    const t = (key: string) => this.i18n.t(key);
    const comm = this.comm();
    const stage = this.store.state()?.stage;
    if (!comm || stage === 'ended' || (stage === 'running' && !this.led())) return undefined;
    const field = <K extends keyof Comm>(
      key: K,
      label: string,
      options: readonly (readonly [string, string])[],
      hint = '',
    ) => ({ key, label, options, hint, value: comm[key] });
    return [
      field(
        'playerChat',
        t('room.contact.commSettings.playerChat'),
        this.options(SCOPES, SCOPE_TEXT),
      ),
      ...(this.chats() && this.led()
        ? [
            field(
              'playerChatWhen',
              t('room.contact.commSettings.playerChatWhen'),
              this.options(ALWAYS, WHEN_TEXT),
            ),
          ]
        : []),
      field(
        'privateTalk',
        t('room.contact.commSettings.privateTalk'),
        this.options(MODES, MODE_TEXT),
        [
          this.mode(comm.privateTalk),
          t('room.contact.commSettings.outside'),
          this.led() ? t('room.contact.commSettings.leadersTalk') : '',
        ]
          .filter(Boolean)
          .join(' '),
      ),
      ...(this.talks() && this.led()
        ? [
            field(
              'privateTalkWhen',
              t('room.contact.commSettings.privateTalkWhen'),
              this.options(DAYTIME, WHEN_TEXT),
              t('room.contact.commSettings.free'),
            ),
          ]
        : []),
      ...(this.led()
        ? [
            field(
              'leaderChatWhen',
              t('room.contact.commSettings.leaderChatWhen'),
              this.options(SOMETIMES, WHEN_TEXT),
            ),
          ]
        : []),
    ];
  });

  protected readonly boxes = computed(() => {
    const t = (key: string) => this.i18n.t(key);
    const comm = this.comm();
    return [
      ...(this.chats() && this.led()
        ? [
            {
              key: 'leaderSeesChat' as const,
              text: t('room.contact.commSettings.leaderSeesChat'),
              hint: t('room.contact.commSettings.leaderSeesChatHint'),
              on: comm?.leaderSeesChat,
            },
          ]
        : []),
      ...(this.chats() && this.talks()
        ? [
            {
              key: 'blockChatInTalk' as const,
              text: t('room.contact.commSettings.blockChatInTalk'),
              hint: '',
              on: comm?.blockChatInTalk,
            },
          ]
        : []),
      ...(this.talks()
        ? [
            {
              key: 'showTalks' as const,
              text: t('room.contact.commSettings.showTalks'),
              hint: this.led()
                ? t('room.contact.commSettings.showTalksLed')
                : t('room.contact.commSettings.showTalksFree'),
              on: comm?.showTalks,
            },
          ]
        : []),
    ];
  });

  protected readonly summary = computed(() => {
    const comm = this.comm();
    return this.i18n.t('room.contact.commSettings.summary', {
      chat: comm ? this.i18n.t(SCOPE_TEXT[comm.playerChat]) : '',
      talks: comm ? this.i18n.t(MODE_TEXT[comm.privateTalk]) : '',
    });
  });

  protected choose(key: keyof Comm, event: Event): void {
    this.change({ [key]: (event.target as HTMLSelectElement).value });
  }

  protected toggle(key: 'leaderSeesChat' | 'blockChatInTalk' | 'showTalks'): void {
    this.change({ [key]: !this.comm()?.[key] });
  }

  /** The choices of a field, in their order, with their text. */
  private options<T extends string>(values: readonly T[], keys: Record<T, string>): Options<T> {
    return values.map((value) => [value, this.i18n.t(keys[value])] as const);
  }

  private change(part: Partial<Comm>): void {
    const old = this.comm();
    if (!old) return;
    const comm = { ...old, ...part };
    // What has just been turned on should work.
    if (part.playerChat && part.playerChat !== 'none' && comm.playerChatWhen === 'never') {
      comm.playerChatWhen = 'always';
    }
    if (part.privateTalk && part.privateTalk !== 'off' && comm.privateTalkWhen === 'never') {
      comm.privateTalkWhen = this.led() ? 'free' : 'always';
    }
    if (this.store.status() === 'open') this.comm.set(comm);
    this.store.send({ type: 'setComm', comm });
  }

  private mode(mode: TalkMode): string {
    switch (mode) {
      case 'invite':
        return this.i18n.t('room.contact.commSettings.invite');
      case 'direct':
        return this.i18n.t('room.contact.commSettings.direct');
      default:
        return '';
    }
  }
}
