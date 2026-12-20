import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  Injectable,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';

export type Tone = 'good' | 'evil';

/** A role that a token can show. */
export interface TokenChoice {
  /** What a note stores, such as the id of the role. */
  id: string;
  name: string;
  tone?: Tone;
  /** The heading it is listed under, such as the group of the role. */
  group?: string;
  /** What the role does, shown when pointing at its token. */
  about?: string;
}

/** The round token beside somebody's picture: whom you take them for. */
export interface SeatToken {
  /** The name of the role, missing while it is unknown. */
  name?: string;
  tone?: Tone;
  /** Whether it is your note rather than what you know for sure. */
  noted?: boolean;
  /** The choice it is set to, if any. */
  chosen?: string;
  /** Sets the token to a choice, or with '' back to unknown. Missing if you may not. */
  set?: (role: string) => void;
  /** Why the role cannot be set now, while the fields can. */
  fixed?: string;
  /** Whether it can be set back to unknown. */
  clearable?: boolean;
  /** Whether it is the same for all the leaders, rather than for you alone. */
  shared?: boolean;
  /** More about the role than its name, such as the side. */
  fields?: TokenField[];
  /** Goes up when the role is handed to you, so that the token shows it. */
  flash?: number;
}

/** Something else to set with the token, such as the side. */
export interface TokenField {
  label: string;
  choices: TokenChoice[];
  chosen?: string;
  /** What the empty choice means, if there is one. */
  none?: string;
  set: (id: string) => void;
}

/** Whether there is anything to set with the token, or to say why not, so that it opens. */
export function opens(token: SeatToken | undefined): boolean {
  return !!token?.set || !!token?.fields?.length || !!token?.fixed;
}

/** Whether you can note things down about the others now: as a player, during the game. */
export function mayNote(store: RoomStore): boolean {
  return store.state()?.stage === 'running' && !store.isLeader() && !store.inGallery();
}

/**
 * What your token for somebody shows: your note, if you have one, or else what
 * you know for sure. Players take notes during the game, about everybody,
 * themselves included; at the end only what is known counts.
 */
export function tokenFor(
  store: RoomStore,
  person: Person,
  known: TokenChoice | undefined,
  choices: readonly TokenChoice[],
): SeatToken {
  const noting = mayNote(store);
  const id = noting ? store.state()?.you.notes?.[person.id] : undefined;
  const note = id === undefined ? undefined : choices.find((choice) => choice.id === id);
  const shown = note ?? known;
  return {
    name: shown?.name,
    tone: shown?.tone,
    noted: !!note,
    chosen: note?.id,
    set: noting ? (role) => store.send({ type: 'note', target: person.id, role }) : undefined,
    clearable: !!note,
  };
}

/**
 * Finds the largest type that a name fits in a token with: no word broken, and
 * not more lines than the round field holds. The words are measured in the
 * font of the page once it is there.
 */
@Injectable({ providedIn: 'root' })
export class TokenFit {
  private readonly document = inject(DOCUMENT);
  private readonly fonts = signal(0);
  private readonly sizes = new Map<string, Fit>();
  private context: CanvasRenderingContext2D | null | undefined;

  constructor() {
    // Whatever was measured before the font of the page was there is measured again.
    const again = () => {
      this.sizes.clear();
      this.context = undefined;
      this.fonts.update((n) => n + 1);
    };
    this.document.fonts?.ready.then(again);
    this.document.fonts?.addEventListener('loadingdone', again);
  }

  fit(name: string): Fit {
    this.fonts();
    let found = this.sizes.get(name);
    if (found === undefined) {
      found = fit(name.split(/\s+/), (text) => this.width(text));
      this.sizes.set(name, found);
    }
    return found;
  }

  /** The width of a text in ems, or a guess where nothing can be measured. */
  private width(text: string): number {
    if (this.context === undefined) {
      this.context = this.document.createElement('canvas').getContext?.('2d') ?? null;
      const family = this.document.defaultView?.getComputedStyle(this.document.body).fontFamily;
      if (this.context) this.context.font = `600 100px ${family || 'sans-serif'}`;
    }
    return this.context ? this.context.measureText(text).width / 100 : text.length * 0.55;
  }
}

/** How a name is set in a token: its size and how wide its lines may run, in percent of the token. */
export interface Fit {
  size: number;
  across: number;
  /** The name with a long word split by a soft hyphen, if it had to be. */
  text?: string;
}

/** A round token is widest in the middle, so one line may run wider than several. */
const ACROSS = [92, 84, 74];
const DOWN = 78;
const LINE = 0.95;
/** Below this size a long word had better be split, in two lines at most. */
const SPLIT = 20;

export function fit(words: string[], width: (text: string) => number): Fit {
  let whole: Fit = { size: 12, across: ACROSS[2] };
  search: for (let size = 30; size > 12; size--) {
    for (const [i, across] of ACROSS.entries()) {
      const lines = wrap(words, width, across / size);
      if (lines !== undefined && lines <= i + 1 && lines * size * LINE <= DOWN) {
        whole = { size, across };
        break search;
      }
    }
  }
  if (whole.size >= SPLIT) return whole;
  const split = hyphenate(words, width);
  return split && split.size > whole.size ? split : whole;
}

/** The largest size at which splitting the long words gives two lines at most. */
function hyphenate(words: string[], width: (text: string) => number): Fit | undefined {
  for (let size = 30; size > 12; size--) {
    const room = ACROSS[1] / size;
    const pieces: string[] = [];
    const shown: string[] = [];
    for (const word of words) {
      const at = width(word) > room ? breakAt(word) : undefined;
      if (at === undefined) {
        pieces.push(word);
        shown.push(word);
      } else {
        pieces.push(`${word.slice(0, at)}-`, word.slice(at));
        shown.push(`${word.slice(0, at)}\u00ad${word.slice(at)}`);
      }
    }
    const lines = wrap(pieces, width, room);
    if (lines !== undefined && lines <= 2) {
      return { size, across: ACROSS[1], text: shown.join(' ') };
    }
  }
  return undefined;
}

const VOWEL = /[aeiouy\u00e0-\u00e6\u00e8-\u00ef\u00f2-\u00f6\u00f9-\u00fc]/i;
const LETTER = /\p{L}/u;

/**
 * Where to split a word: before a consonant that a vowel follows, as in
 * Dorfbe-wohner or Stone-mason, nearest the middle, keeping ch, ck, ph, sh,
 * th and sch together.
 */
export function breakAt(word: string): number | undefined {
  let best: number | undefined;
  for (let k = 2; k <= word.length - 2; k++) {
    if (VOWEL.test(word[k]) || !LETTER.test(word[k]) || !VOWEL.test(word[k + 1])) continue;
    let at = k;
    if (['ch', 'ck', 'ph', 'sh', 'th'].includes(word.slice(at - 1, at + 1).toLowerCase())) at--;
    if (word.slice(at - 1, at + 1).toLowerCase() === 'sc') at--;
    if (at < 2) continue;
    const middle = word.length / 2;
    if (best === undefined || Math.abs(at - middle) < Math.abs(best - middle)) best = at;
  }
  return best;
}

/** How many lines the words take in a given room, or nothing if a word is too long for it. */
function wrap(words: string[], width: (text: string) => number, room: number): number | undefined {
  let lines = 1;
  let line = '';
  for (const word of words) {
    if (width(word) > room) return undefined;
    const longer = line ? `${line} ${word}` : word;
    if (!line || width(longer) <= room) line = longer;
    else {
      lines++;
      line = word;
    }
  }
  return lines;
}

/**
 * A token as a round field: the name of the role in the color of its side, or
 * the sign of Lying Circles while it is unknown. A note has a dashed border.
 * Its size comes from outside; on small tokens the name shrinks to its start.
 */
@Component({
  selector: 'app-role-token',
  imports: [NgOptimizedImage],
  template: `
    @if (token().name; as name) {
      <span
        class="hidden text-center leading-[0.95] font-semibold [overflow-wrap:anywhere] @min-[2.5rem]:block"
        [style.font-size.cqw]="fitted().size"
        [style.width.%]="fitted().across"
        >{{ fitted().text ?? name }}</span
      >
      <span class="text-[42cqw] leading-none font-semibold @min-[2.5rem]:hidden">{{
        short()
      }}</span>
    } @else {
      <img ngSrc="favicon-128.png" width="128" height="128" alt="" class="size-full scale-112" />
    }
  `,
  host: {
    class:
      '@container bg-night flex aspect-square items-center justify-center overflow-hidden rounded-full border-2 shadow-md shadow-black/60',
    '[class]': 'look()',
    '[class.border-dashed]': 'token().noted',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleToken {
  readonly token = input.required<SeatToken>();
  private readonly fits = inject(TokenFit);

  protected readonly look = computed(() => {
    const { name, tone } = this.token();
    if (!name) return 'border-line';
    if (tone === 'good') return 'border-good text-good';
    if (tone === 'evil') return 'border-evil text-evil';
    return 'border-muted text-ink';
  });
  protected readonly fitted = computed(() => this.fits.fit(this.token().name ?? ''));
  protected readonly short = computed(() => [...(this.token().name ?? '')].slice(0, 2).join(''));
}
