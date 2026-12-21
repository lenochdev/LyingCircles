import { Injectable, effect, inject, untracked } from '@angular/core';
import { Effects } from '../core/effects';
import { RoomStore } from '../core/room-store';
import { Contacts } from './contact/contacts';

/**
 * The sounds of the room for you alone: when somebody asks you into a private talk,
 * and when you go into one and leave it again. Not when the page has just been
 * loaded: only a change is news.
 */
@Injectable()
export class RoomSounds {
  constructor() {
    const store = inject(RoomStore);
    const contacts = inject(Contacts);
    const effects = inject(Effects);

    let asking: ReadonlySet<string> | undefined;
    effect(() => {
      const now = new Set(contacts.invitations().map(({ person }) => person.id));
      const was = asking;
      asking = now;
      if (was && [...now].some((id) => !was.has(id))) untracked(() => effects.play('talkInvite'));
    });

    let talking: boolean | undefined;
    effect(() => {
      if (!store.state()) return;
      const now = store.inTalk();
      const was = talking;
      talking = now;
      if (was !== undefined && was !== now) {
        untracked(() => effects.play(now ? 'talkEnter' : 'talkLeave'));
      }
    });
  }
}
