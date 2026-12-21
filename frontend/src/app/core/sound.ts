import { Injectable, signal } from '@angular/core';
import { readStorage, removeStorage, writeStorage } from './storage';

/** Set while somebody has turned the sound of the page off, so it stays off next time. */
const OFF_KEY = 'lying-circles:sound-off';

/**
 * Whether the page makes sound: the voices of the others, the gong and the sound
 * effects. It is only about what you hear; the others still hear you while yours
 * is off.
 */
@Injectable({ providedIn: 'root' })
export class Sound {
  readonly on = signal(readStorage(OFF_KEY) === null);

  set(on: boolean): void {
    this.on.set(on);
    if (on) removeStorage(OFF_KEY);
    else writeStorage(OFF_KEY, '1');
  }
}
