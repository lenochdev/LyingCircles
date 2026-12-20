import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { I18n, Text } from './i18n';
import { Kind, Person, ServerMessage, TableCommand, TableState } from './protocol';
import { RoomRef, roomPath, roomUrl } from './sessions';

export type ConnectionStatus = 'connecting' | 'open' | 'lost' | 'rejected' | 'removed';

const CLOSE_AUTH = 4001;
const CLOSE_REMOVED = 4002;
const MAX_RETRY_MS = 10_000;

/** The live state of one room. Provided by the room page, so it ends with it. */
@Injectable()
export class RoomStore implements OnDestroy {
  private readonly i18n = inject(I18n);

  private readonly received = signal<TableState | null>(null);
  /** The state as the server sent it, but with names for the empty seats. */
  readonly state = computed(() => this.named(this.received()));
  readonly kinds = signal<Kind[]>([]);
  /** Large things a game sends only once, e.g. all roles. */
  readonly content = signal<unknown>(null);
  readonly status = signal<ConnectionStatus>('connecting');
  readonly error = signal<Text | null>(null);
  readonly link = signal('');
  readonly room = signal<RoomRef | undefined>(undefined);
  /** Hides everything only you may know, e.g. while you share your screen. */
  readonly covered = signal(false);
  /**
   * Counts up whenever the server refuses a command or one cannot be sent. What a
   * control shows ahead of the server goes back to the state then, see Toggle.
   */
  readonly refused = signal(0);

  readonly kind = computed(() => this.kinds().find((k) => k.id === this.state()?.kind));
  readonly isHost = computed(() => this.state()?.you.host ?? false);
  /** Leading means to know everything and not to play. */
  readonly isLeader = computed(() => this.state()?.you.leads ?? false);
  /** Whether you watch without a seat. */
  readonly inGallery = computed(() => this.state()?.you.gallery ?? false);
  /** Whether you know everything, as leaders and spectators do. */
  readonly seesAll = computed(() => this.state()?.you.seesAll ?? false);
  /** Whether the page shows everything you know: not while you cover it, see covered. */
  readonly showsAll = computed(() => this.seesAll() && !this.covered());
  readonly hosts = computed(() => (this.state()?.people ?? []).filter((p) => p.host));
  readonly leaders = computed(() => (this.kind()?.led ? this.hosts() : []));
  /**
   * All seats in their order. Empty ones only exist in the lobby; in games with a
   * game master they are free seats.
   */
  readonly seats = computed(() => (this.state()?.seats ?? []).map((id) => this.people().get(id)));
  /** In the order they sit. */
  readonly players = computed(() => this.seats().filter((person) => person !== undefined));
  /** Those who watch without a seat, in the order they came. */
  readonly gallery = computed(() => {
    const seated = new Set(this.state()?.seats);
    const leaders = new Set(this.leaders().map((p) => p.id));
    return (this.state()?.people ?? []).filter((p) => !seated.has(p.id) && !leaders.has(p.id));
  });
  /** Seats without a person, which somebody can take over. */
  readonly freeSeats = computed(() => this.players().filter((p) => p.free));
  /** Those who sit in the circle, without the free seats. */
  readonly seated = computed(() => this.players().filter((p) => !p.free));
  readonly me = computed(() => this.person(this.state()?.you.id));
  /** The phase of the game if it is called night or day, whatever its engine. */
  readonly timeOfDay = computed(() => {
    const phase = (this.state()?.game as { phase?: unknown } | null | undefined)?.phase;
    return phase === 'night' || phase === 'day' ? phase : undefined;
  });
  /** Whether the game is in a phase called night, whatever its engine. */
  readonly night = computed(() => this.timeOfDay() === 'night');
  /** Whether you are in a private talk right now, also as a leader who came along. */
  readonly inTalk = computed(() => {
    const state = this.state();
    return !!state?.talks?.some((talk) => talk.space === state.you.space);
  });
  /** Whether pictures are shown and sent where you are: at night only in a private talk. */
  readonly pictures = computed(() => !this.night() || this.inTalk());

  private readonly people = computed(
    () => new Map((this.state()?.people ?? []).map((p) => [p.id, p])),
  );

  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private errorTimer?: ReturnType<typeof setTimeout>;
  private attempts = 0;

  connect(room: RoomRef, token: string): void {
    clearTimeout(this.retry);
    const previous = this.socket;
    this.socket = undefined;
    previous?.close();
    this.status.set('connecting');
    this.room.set(room);
    this.link.set(location.origin + roomPath(room));
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${scheme}://${location.host}${roomUrl(room)}/ws`);
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket === socket) socket.send(JSON.stringify({ token }));
    };
    socket.onmessage = (event: MessageEvent<string>) => {
      if (this.socket !== socket) return;
      try {
        this.receive(JSON.parse(event.data));
      } catch {
        this.showError({ key: 'common.failed' });
      }
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      if (event.code === CLOSE_AUTH) return this.status.set('rejected');
      if (event.code === CLOSE_REMOVED) return this.status.set('removed');
      this.status.set('lost');
      const delay = Math.min(MAX_RETRY_MS, 500 * 2 ** this.attempts++);
      this.retry = setTimeout(() => void this.reconnect(socket, room, token), delay);
    };
  }

  /** A failed WebSocket does not say why, so ask whether the room still exists. */
  private async reconnect(socket: WebSocket, room: RoomRef, token: string): Promise<void> {
    const response = await fetch(roomUrl(room)).catch(() => null);
    if (this.socket !== socket) return; // left or replaced in the meantime
    if (response?.status === 404) return this.status.set('rejected');
    this.connect(room, token);
  }

  send(command: TableCommand): void {
    this.play(command);
  }

  /** Sends a command that only the current game understands. */
  play(command: { type: string }): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(command));
    } else {
      this.refused.update((n) => n + 1);
      this.showError({ key: 'common.disconnected' });
    }
  }

  /**
   * The state of the current game, or undefined if it belongs to another
   * engine. That happens for a moment when the host picks another game.
   */
  game<T>(engine: string): T | undefined {
    return this.kind()?.engine === engine ? (this.state()?.game as T) : undefined;
  }

  showError(message: Text): void {
    this.error.set(message);
    clearTimeout(this.errorTimer);
    this.errorTimer = setTimeout(() => this.error.set(null), 6000);
  }

  person(id: string | undefined): Person | undefined {
    return id === undefined ? undefined : this.people().get(id);
  }

  name(id: string | undefined): string {
    return this.person(id)?.name ?? this.i18n.t('common.unknown');
  }

  /** The name of a space in the language of the page. */
  spaceName(id: string | undefined): string {
    const state = this.state();
    const name = this.i18n.local(state?.spaces.find((s) => s.id === id)?.name);
    const talk = state?.talks?.find((t) => t.space === id);
    if (!talk?.peers.includes(state?.you.id ?? '')) return name;
    const others = talk.peers.filter((peer) => peer !== state?.you.id).map((p) => this.name(p));
    const names = new Intl.ListFormat(this.i18n.lang(), { type: 'conjunction' }).format(others);
    return this.i18n.t('common.talkWith', { space: name, name: names });
  }

  ngOnDestroy(): void {
    clearTimeout(this.retry);
    clearTimeout(this.errorTimer);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  private receive(message: ServerMessage): void {
    if (message.type === 'error') {
      this.refused.update((n) => n + 1);
      return this.showError(message.message);
    }
    this.attempts = 0;
    this.status.set('open');
    if (message.kinds) this.kinds.set(message.kinds);
    if (message.content) this.content.set(message.content);
    this.received.set(message.state);
  }

  /** Gives each empty seat the name of its number, in the language of the page. */
  private named(state: TableState | null): TableState | null {
    if (!state?.people.some((p) => p.free && !p.name)) return state;
    const people = state.people.map((p) =>
      p.free && !p.name
        ? {
            ...p,
            empty: true,
            name: this.i18n.t('room.circle.seatName', { seat: state.seats.indexOf(p.id) + 1 }),
          }
        : p,
    );
    return { ...state, people };
  }
}
