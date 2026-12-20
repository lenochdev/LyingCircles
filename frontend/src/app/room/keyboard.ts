import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injectable,
  inject,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../core/i18n';
import { Person } from '../core/protocol';
import { RoomStore } from '../core/room-store';
import { Sound } from '../core/sound';
import { Voice } from '../core/voice';
import type { HandAction } from './circle';
import { Contacts } from './contact/contacts';

/**
 * Keys for what is needed most at the table, while nobody types:
 * Space raises or lowers your hand (or your vote), Enter and then a click on
 * somebody asks them to talk alone, Backspace leaves the talk you are in, the
 * full stop turns the microphone on and off, the comma the camera, and the
 * hyphen the sound of the page.
 */
@Injectable()
export class Shortcuts {
  private readonly store = inject(RoomStore);
  private readonly contacts = inject(Contacts);
  private readonly voice = inject(Voice);
  private readonly sound = inject(Sound);
  private readonly i18n = inject(I18n);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  /** What the hand at your own picture does now, set by the seat, see Seat. */
  readonly hand = signal<HandAction | undefined>(undefined);
  /** After Enter, the next click on somebody asks them to talk alone. */
  readonly inviting = signal(false);
  /** What a key has just done, for a moment. */
  readonly notice = signal<string | null>(null);

  /** Answers a key, and says whether it meant something. */
  press(key: string): boolean {
    switch (key) {
      case ' ': {
        const hand = this.hand();
        hand?.toggle();
        return !!hand;
      }
      case 'Enter':
        if (this.store.inGallery()) return false;
        this.inviting.update((on) => !on);
        return true;
      case 'Escape':
        if (!this.inviting()) return false;
        this.inviting.set(false);
        return true;
      case 'Backspace':
        if (!this.contacts.room()) return false;
        this.contacts.leaveRoom();
        return true;
      case '.':
        if (!this.speaks()) return false;
        void this.voice.toggleMic();
        this.tell(this.i18n.t(this.voice.micOn() ? 'room.keys.micOn' : 'room.keys.micOff'));
        return true;
      case ',':
        if (!this.speaks()) return false;
        void this.voice.toggleCamera();
        this.tell(
          this.i18n.t(this.voice.cameraOn() ? 'room.keys.cameraOn' : 'room.keys.cameraOff'),
        );
        return true;
      case '-':
        void this.voice.toggleSound();
        this.tell(this.i18n.t(this.sound.on() ? 'room.keys.soundOn' : 'room.keys.soundOff'));
        return true;
    }
    return false;
  }

  /**
   * Asks somebody to talk alone, or into your talk, as the button by their
   * picture does; accepts if they have asked you. Ends the choice after Enter.
   */
  talkTo(person: Person): void {
    this.inviting.set(false);
    const send = (type: 'inviteTalk' | 'acceptTalk') =>
      this.store.send({ type, target: person.id });
    switch (this.contacts.relation(person.id)) {
      case 'invites you':
        send('acceptTalk');
        return;
      case 'talking':
      case 'invited':
        return;
    }
    if (this.contacts.mayTalkWith(person)) {
      send('inviteTalk');
    } else {
      this.tell(this.i18n.t('room.keys.cannotTalk', { name: person.name }));
    }
  }

  private speaks(): boolean {
    return this.voice.status() === 'on' && !this.voice.listening();
  }

  private tell(text: string): void {
    this.notice.set(text);
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(null), 2500);
  }
}

/** Elements that take Space or Enter themselves when reached by the keyboard. */
const ACTIVATABLE = 'button, a[href], summary, [role="button"], input, [tabindex]';

/** Whether keys go into a field to write in. */
function writing(target: Element | null): boolean {
  if (!target) return false;
  if (target.closest('textarea, select, [contenteditable=""], [contenteditable="true"]')) {
    return true;
  }
  return (
    target instanceof HTMLInputElement &&
    !['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit'].includes(
      target.type,
    )
  );
}

/**
 * Listens for the keys of Shortcuts on the whole page and says what they
 * do while it is not plain to see.
 */
@Component({
  selector: 'app-keyboard',
  imports: [TranslatePipe],
  template: `
    <div role="status">
      @if (shortcuts.inviting()) {
        <p class="bg-lamp text-night rounded-lg px-4 py-2 font-medium shadow-lg">
          {{ 'room.keys.choose' | translate }}
        </p>
      } @else if (shortcuts.notice(); as notice) {
        <p class="bg-ink text-night rounded-lg px-4 py-2 font-medium shadow-lg">{{ notice }}</p>
      }
    </div>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Keyboard {
  private readonly store = inject(RoomStore);
  protected readonly shortcuts = inject(Shortcuts);
  /**
   * Whether the focus was last moved with the keyboard. Browsers show that
   * with :focus-visible, but also after a click as soon as a key is pressed.
   */
  private tabbing = false;

  constructor() {
    const keydown = (event: KeyboardEvent) => this.keydown(event);
    const tab = (event: KeyboardEvent) => {
      if (event.key === 'Tab') this.tabbing = true;
    };
    const pointer = () => (this.tabbing = false);
    // After a click elsewhere than on somebody, Enter no longer counts. Clicks on
    // somebody end it first, see Seat.
    const click = () => this.shortcuts.inviting.set(false);
    document.addEventListener('keydown', tab, { capture: true });
    document.addEventListener('pointerdown', pointer, { capture: true });
    document.addEventListener('keydown', keydown);
    document.addEventListener('click', click);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('keydown', tab, { capture: true });
      document.removeEventListener('pointerdown', pointer, { capture: true });
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('click', click);
    });
  }

  private keydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.isComposing || this.store.status() !== 'open' || !this.store.state()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (writing(target)) return;
    // Who moves through the page with the keyboard presses buttons with Space
    // and Enter; after a click the button keeps the focus, but means nothing.
    const focused = target?.closest(ACTIVATABLE);
    if ((event.key === ' ' || event.key === 'Enter') && focused && this.tabbing) return;
    if (event.repeat) {
      if ([' ', 'Enter', 'Backspace', '.', ',', '-'].includes(event.key)) event.preventDefault();
      return;
    }
    if (this.shortcuts.press(event.key)) event.preventDefault();
  }
}
