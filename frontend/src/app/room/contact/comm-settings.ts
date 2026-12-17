import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { ChatScope, Comm, CommWhen, TalkMode } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { Toggle } from '../toggle';

type Options<T extends string> = readonly (readonly [value: T, text: string])[];

const SCOPES: Options<ChatScope> = [
  ['none', 'Aus'],
  ['neighbors', 'Nur wer nebeneinander sitzt'],
  ['anyone', 'Alle mit allen'],
];
const MODES: Options<TalkMode> = [
  ['off', 'Aus'],
  ['invite', 'Auf Einladung'],
  ['direct', 'Ohne Einladung'],
];
const DAYTIME: Options<CommWhen> = [
  ['day', 'Nur am Tag'],
  ['free', 'Nur in freier Zeit'],
];
const ALWAYS: Options<CommWhen> = [['always', 'Jederzeit'], ...DAYTIME];
const SOMETIMES: Options<CommWhen> = [...ALWAYS, ['never', 'Nie']];

/** Lets hosts choose who can write to and talk with whom. */
@Component({
  selector: 'app-comm-settings',
  imports: [Toggle],
  template: `
    @if (fields(); as fields) {
      <details class="panel">
        <summary class="text-lg font-semibold">
          Chat und Gespräche einstellen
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

  /** Changed right away, so that the next change does not undo one that is on its way. */
  private readonly comm = linkedSignal(() => this.store.state()?.comm);
  /** Only led games know day and night, and somebody to write to. */
  private readonly led = computed(() => this.store.kind()?.led ?? false);
  private readonly chats = computed(() => this.comm()?.playerChat !== 'none');
  private readonly talks = computed(() => this.comm()?.privateTalk !== 'off');

  protected readonly fields = computed(() => {
    const comm = this.comm();
    const stage = this.store.state()?.stage;
    if (!comm || stage === 'ended' || (stage === 'running' && !this.led())) return undefined;
    const free = 'Freie Zeit ist am Tag, solange ihr weder nominiert noch abstimmt.';
    const field = <K extends keyof Comm>(
      key: K,
      label: string,
      options: readonly (readonly [string, string])[],
      hint = '',
    ) => ({ key, label, options, hint, value: comm[key] });
    return [
      field('playerChat', 'Chat untereinander', SCOPES),
      ...(this.chats() && this.led() ? [field('playerChatWhen', 'Chat möglich', ALWAYS)] : []),
      field('privateTalk', 'Einzelgespräche', MODES, this.mode(comm.privateTalk)),
      ...(this.talks() && this.led()
        ? [field('privateTalkWhen', 'Gespräche möglich', DAYTIME, free)]
        : []),
      ...(this.led()
        ? [field('leaderChatWhen', 'Nachrichten an die Spielleitung', SOMETIMES)]
        : []),
    ];
  });

  protected readonly boxes = computed(() => {
    const comm = this.comm();
    return [
      ...(this.chats() && this.led()
        ? [
            {
              key: 'leaderSeesChat' as const,
              text: 'Spielleitung liest mit',
              hint: 'Alle sehen, ob das an ist. Was vorher privat war, bleibt privat.',
              on: comm?.leaderSeesChat,
            },
          ]
        : []),
      ...(this.chats() && this.talks()
        ? [
            {
              key: 'blockChatInTalk' as const,
              text: 'Kein Chat während eines Einzelgesprächs',
              hint: '',
              on: comm?.blockChatInTalk,
            },
          ]
        : []),
      ...(this.talks()
        ? [
            {
              key: 'showTalks' as const,
              text: 'Alle sehen, wer gerade ein Einzelgespräch führt',
              hint: this.led()
                ? 'Sonst sieht das nur die Spielleitung.'
                : 'Sonst wissen das nur die beiden selbst.',
              on: comm?.showTalks,
            },
          ]
        : []),
    ];
  });

  protected readonly summary = computed(() => {
    const comm = this.comm();
    const text = <T extends string>(options: Options<T>, value?: T) =>
      options.find(([v]) => v === value)?.[1] ?? '';
    return `Chat: ${text(SCOPES, comm?.playerChat)}. Einzelgespräche: ${text(MODES, comm?.privateTalk)}.`;
  });

  protected choose(key: keyof Comm, event: Event): void {
    this.change({ [key]: (event.target as HTMLSelectElement).value });
  }

  protected toggle(key: 'leaderSeesChat' | 'blockChatInTalk' | 'showTalks'): void {
    this.change({ [key]: !this.comm()?.[key] });
  }

  private change(part: Partial<Comm>): void {
    const old = this.comm();
    if (!old) return;
    const comm = { ...old, ...part };
    // What has just been turned on should work.
    if (part.playerChat && comm.playerChatWhen === 'never') comm.playerChatWhen = 'always';
    if (part.privateTalk && comm.privateTalkWhen === 'never') {
      comm.privateTalkWhen = this.led() ? 'free' : 'always';
    }
    this.comm.set(comm);
    this.store.send({ type: 'setComm', comm });
  }

  private mode(mode: TalkMode): string {
    switch (mode) {
      case 'invite':
        return 'Sobald die andere Person zustimmt, seid ihr zusammen in einem eigenen Raum.';
      case 'direct':
        return 'Wer jemanden anspricht, geht schon vor und wartet dort.';
      default:
        return '';
    }
  }
}
