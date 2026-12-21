import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  LucideCircleCheck,
  LucideCircleDashed,
  LucideFileBraces,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { errorText } from '../../core/core-text';
import { CharacterPipe, LocalPipe, Text } from '../../core/i18n';
import { request } from '../../core/sessions';

/** A script of another game that the host loaded: a JSON list of its roles. */
export interface LoadedScript {
  /** The name of its file, for a script that has none. */
  name: string;
  content: unknown[];
}

/** A file that somebody uploaded to say what the roles of scripts are. */
interface RoleFile {
  name: string;
  /** What it holds, or nothing if it is no JSON or too large. */
  content?: unknown;
  /** What is wrong with it, as the page or the server says. */
  error?: Text;
}

/** What the server says about a script and the files. */
interface ScriptReply {
  name: string;
  roles: { id: string; name: Text; found: boolean }[];
  /** Whether the files say what applies when two roles meet, even that nothing does. */
  pairRules: boolean;
  /** Whether the files give the order of the nights. */
  nightOrder: boolean;
  files: (Text | null)[];
  /** The role set, once nothing is missing. */
  set?: object;
  error?: Text;
}

/** The largest file of roles, and all of them together, in bytes, as the server takes them. */
const MAX_FILE = 2_000_000;
const MAX_FILES = 4_000_000;
/** How many files the server takes. */
const MAX_COUNT = 10;

/**
 * The files of roles that people uploaded, kept for every script loaded until the
 * page is closed.
 */
@Injectable({ providedIn: 'root' })
export class RoleFiles {
  readonly files = signal<RoleFile[]>([]);
}

/**
 * The dialog that comes up when a host loads a script of another game. Lying Circles
 * brings nothing of it along, so it asks to upload its roles, what applies when two
 * of them meet and its night order, and shows what is still missing. The script is
 * loaded once the files bring all three.
 */
@Component({
  selector: 'app-script-import',
  imports: [
    CharacterPipe,
    LocalPipe,
    LucideCircleCheck,
    LucideCircleDashed,
    LucideFileBraces,
    LucideUpload,
    LucideX,
    TranslatePipe,
  ],
  template: `
    <dialog
      #dialog
      class="bg-panel text-ink m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,100vw-2rem)] overflow-y-auto rounded-xl p-4 backdrop:bg-black/60"
      aria-labelledby="script-import-title"
      (close)="closed.emit()"
    >
      @if (script(); as script) {
        <h2
          id="script-import-title"
          class="text-lg font-semibold text-balance outline-none"
          tabindex="-1"
          autofocus
        >
          {{ 'room.lobby.scriptImport.title' | translate: { name: reply()?.name ?? script.name } }}
        </h2>
        <p class="mt-2 text-pretty">{{ 'room.lobby.scriptImport.about' | translate }}</p>
        <p class="text-muted mt-2 text-sm text-pretty">
          {{ 'room.lobby.scriptImport.rulesAbout' | translate }}
        </p>

        <label class="btn btn-primary mt-4 flex w-full cursor-pointer">
          <svg lucideUpload size="18" aria-hidden="true"></svg>
          {{ 'room.lobby.scriptImport.upload' | translate }}
          <input
            type="file"
            accept="application/json,.json"
            multiple
            class="sr-only"
            (change)="upload($event)"
          />
        </label>

        @if (files().length) {
          <h3 class="mt-4 text-sm font-semibold">
            {{ 'room.lobby.scriptImport.files' | translate }}
          </h3>
          <ul class="mt-1 space-y-1">
            @for (file of files(); track $index) {
              <li class="bg-raised flex items-start gap-2 rounded-lg py-1 pr-1 pl-2">
                <svg lucideFileBraces size="18" class="mt-1.5 shrink-0" aria-hidden="true"></svg>
                <span class="min-w-0 flex-1 py-1">
                  <span class="block truncate">{{ file.name }}</span>
                  @if (fileError($index); as error) {
                    <span class="text-evil block text-sm text-pretty">{{ error | local }}</span>
                  }
                </span>
                <button
                  type="button"
                  class="btn btn-quiet btn-icon size-8 min-h-8"
                  [attr.aria-label]="
                    'room.lobby.scriptImport.remove' | translate: { name: file.name }
                  "
                  (click)="remove($index)"
                >
                  <svg lucideX size="16" aria-hidden="true"></svg>
                </button>
              </li>
            }
          </ul>
          <p class="text-muted mt-1 text-sm text-pretty">
            {{ 'room.lobby.scriptImport.kept' | translate }}
          </p>
        }

        @if (reply(); as reply) {
          <h3 id="script-import-needs" class="mt-4 text-sm font-semibold">
            {{ 'room.lobby.scriptImport.needs' | translate }}
          </h3>
          <ul class="mt-1 space-y-1" aria-labelledby="script-import-needs">
            @for (need of needs(); track need.key) {
              <li class="flex items-start gap-2">
                @if (need.given) {
                  <svg
                    lucideCircleCheck
                    size="18"
                    class="text-good mt-0.5 shrink-0"
                    aria-hidden="true"
                  ></svg>
                } @else {
                  <svg
                    lucideCircleDashed
                    size="18"
                    class="text-evil mt-0.5 shrink-0"
                    aria-hidden="true"
                  ></svg>
                }
                <span class="min-w-0">
                  {{ need.key | translate }}
                  <span class="sr-only">
                    {{
                      (need.given
                        ? 'room.lobby.scriptImport.given'
                        : 'room.lobby.scriptImport.missing'
                      ) | translate
                    }}
                  </span>
                  @if (!need.given && need.about) {
                    <span class="text-muted block text-sm text-pretty">{{
                      need.about | translate
                    }}</span>
                  }
                </span>
              </li>
            }
          </ul>
          <div class="mt-4 flex items-baseline justify-between gap-2">
            <h3 id="script-import-roles" class="text-sm font-semibold">
              {{ 'room.lobby.scriptImport.roles' | translate }}
            </h3>
            <span class="text-muted text-sm">
              {{
                'room.lobby.scriptImport.count'
                  | translate: { found: found(), all: reply.roles.length }
              }}
            </span>
          </div>
          <ul
            class="mt-1 grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-3 gap-y-0.5"
            aria-labelledby="script-import-roles"
          >
            @for (role of reply.roles; track role.id) {
              <li
                class="flex min-w-0 items-center gap-1.5 text-sm"
                [class.text-muted]="!role.found"
              >
                @if (role.found) {
                  <svg
                    lucideCircleCheck
                    size="16"
                    class="text-good shrink-0"
                    aria-hidden="true"
                  ></svg>
                } @else {
                  <svg
                    lucideCircleDashed
                    size="16"
                    class="text-evil shrink-0"
                    aria-hidden="true"
                  ></svg>
                }
                <span class="truncate">{{ role.name | character }}</span>
                <span class="sr-only">
                  {{
                    (role.found
                      ? 'room.lobby.scriptImport.found'
                      : 'room.lobby.scriptImport.missing'
                    ) | translate
                  }}
                </span>
              </li>
            }
          </ul>
        }

        <p class="mt-4 text-sm text-pretty" aria-live="polite">
          @if (error(); as error) {
            <span class="text-evil">{{ error | local }}</span>
          } @else if (busy()) {
            <span class="text-muted">{{ 'room.lobby.scriptImport.checking' | translate }}</span>
          } @else if (incomplete()) {
            {{ 'room.lobby.scriptImport.incomplete' | translate }}
          } @else if (reply()?.set) {
            {{ 'room.lobby.scriptImport.complete' | translate }}
          }
        </p>

        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn btn-quiet" (click)="close()">
            {{ 'room.lobby.scriptImport.cancel' | translate }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="busy() || !reply()?.set"
            (click)="finish()"
          >
            {{ 'room.lobby.scriptImport.load' | translate }}
          </button>
        </div>
      }
    </dialog>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScriptImport {
  /** The script to load, or nothing while the dialog is closed. */
  readonly script = input<LoadedScript | null>(null);
  /** The role set made from the script, to load. */
  readonly load = output<object>();
  readonly closed = output<void>();

  protected readonly files = inject(RoleFiles).files;
  protected readonly reply = signal<ScriptReply | null>(null);
  protected readonly busy = signal(false);
  /** What is wrong with the script itself. */
  protected readonly error = signal<Text | null>(null);
  protected readonly found = computed(
    () => this.reply()?.roles.filter((role) => role.found).length ?? 0,
  );
  /** What the files must bring, and whether they do. */
  protected readonly needs = computed(() => {
    const reply = this.reply();
    if (!reply) return [];
    return [
      {
        key: 'room.lobby.scriptImport.needRoles',
        given: this.found() === reply.roles.length,
        about: '',
      },
      {
        key: 'room.lobby.scriptImport.needPairRules',
        given: reply.pairRules,
        about: 'room.lobby.scriptImport.needPairRulesAbout',
      },
      { key: 'room.lobby.scriptImport.needNightOrder', given: reply.nightOrder, about: '' },
    ];
  });
  protected readonly incomplete = computed(() => this.needs().some((need) => !need.given));

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  /** Counts the questions to the server, so that only the last answer counts. */
  private asked = 0;

  constructor() {
    afterRenderEffect(() => {
      const open = !!this.script();
      const dialog = this.dialog().nativeElement;
      if (open && !dialog.open) dialog.showModal();
      else if (!open && dialog.open) dialog.close();
    });
    // Asks the server again whenever the script or the files change.
    effect(() => {
      const script = this.script();
      const files = this.files();
      untracked(() => void this.check(script, files));
    });
  }

  /** What is wrong with a file, as the page or the server says. */
  protected fileError(index: number): Text | null {
    const file = this.files()[index];
    if (file.error) return file.error;
    const sent = this.files()
      .slice(0, index)
      .filter((f) => f.content !== undefined).length;
    return this.reply()?.files[sent] ?? null;
  }

  protected async upload(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const chosen = [...(field.files ?? [])];
    field.value = '';
    const added: RoleFile[] = [];
    let size = this.files().reduce((sum, f) => sum + JSON.stringify(f.content ?? null).length, 0);
    for (const file of chosen) {
      size += file.size;
      if (file.size > MAX_FILE || size > MAX_FILES) {
        added.push({ name: file.name, error: { key: 'room.lobby.gamePicker.tooLarge' } });
        continue;
      }
      try {
        added.push({ name: file.name, content: JSON.parse(await file.text()) });
      } catch {
        added.push({ name: file.name, error: { key: 'room.lobby.gamePicker.noJson' } });
      }
    }
    this.files.update((files) => [...files, ...added].slice(-MAX_COUNT));
  }

  protected remove(index: number): void {
    this.files.update((files) => files.filter((_, i) => i !== index));
  }

  protected finish(): void {
    const set = this.reply()?.set;
    if (!set) return;
    this.load.emit(set);
    this.close();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  private async check(script: LoadedScript | null, files: RoleFile[]): Promise<void> {
    const ask = ++this.asked;
    if (!script) {
      this.reply.set(null);
      this.error.set(null);
      return;
    }
    this.busy.set(true);
    try {
      const reply = await request<ScriptReply>('/api/scripts', {
        script: script.content,
        name: script.name,
        files: files.filter((f) => f.content !== undefined).map((f) => f.content),
      });
      if (ask !== this.asked) return;
      this.reply.set(reply);
      this.error.set(reply.error ?? null);
    } catch (e) {
      if (ask !== this.asked) return;
      this.reply.set(null);
      this.error.set(errorText(e));
    } finally {
      if (ask === this.asked) this.busy.set(false);
    }
  }
}
