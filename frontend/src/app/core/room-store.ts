import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import {
  CHAMBER_PREFIX,
  Command,
  GameState,
  Person,
  Role,
  RoleSet,
  ServerMessage,
} from './protocol';
import { RoomRef, roomUrl } from './sessions';

export type ConnectionStatus = 'connecting' | 'open' | 'lost' | 'rejected' | 'removed';

const CLOSE_AUTH = 4001;
const CLOSE_REMOVED = 4002;
const MAX_RETRY_MS = 10_000;

/** The live state of one room. Provided by the room page, so it ends with it. */
@Injectable()
export class RoomStore implements OnDestroy {
  readonly state = signal<GameState | null>(null);
  readonly roleSet = signal<RoleSet | null>(null);
  readonly status = signal<ConnectionStatus>('connecting');
  readonly error = signal<string | null>(null);

  readonly isLeader = computed(() => this.state()?.you.isLeader ?? false);
  readonly leaders = computed(() => this.state()?.leaders ?? []);
  readonly players = computed(() => this.state()?.players ?? []);
  readonly me = computed(() => this.person(this.state()?.you.id));
  readonly vote = computed(() => this.state()?.nominations.find((n) => n.open));

  private readonly people = computed(
    () => new Map([...this.leaders(), ...this.players()].map((p) => [p.id, p])),
  );
  private readonly roles = computed(
    () => new Map((this.roleSet()?.roles ?? []).map((r) => [r.id, r])),
  );

  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private errorTimer?: ReturnType<typeof setTimeout>;
  private attempts = 0;

  connect(room: RoomRef, token: string): void {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${scheme}://${location.host}${roomUrl(room)}/ws`);
    this.socket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ token }));
    socket.onmessage = (event: MessageEvent<string>) => this.receive(JSON.parse(event.data));
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      if (event.code === CLOSE_AUTH) return this.status.set('rejected');
      if (event.code === CLOSE_REMOVED) return this.status.set('removed');
      this.status.set('lost');
      const delay = Math.min(MAX_RETRY_MS, 500 * 2 ** this.attempts++);
      this.retry = setTimeout(() => void this.reconnect(room, token), delay);
    };
  }

  /** A failed WebSocket does not say why, so ask whether the room still exists. */
  private async reconnect(room: RoomRef, token: string): Promise<void> {
    const response = await fetch(roomUrl(room)).catch(() => null);
    if (!this.socket) return; // the page was left in the meantime
    if (response?.status === 404) return this.status.set('rejected');
    this.connect(room, token);
  }

  send(command: Command): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(command));
    } else {
      this.showError('Die Verbindung ist gerade unterbrochen.');
    }
  }

  showError(message: string): void {
    this.error.set(message);
    clearTimeout(this.errorTimer);
    this.errorTimer = setTimeout(() => this.error.set(null), 6000);
  }

  person(id: string | undefined): Person | undefined {
    return id === undefined ? undefined : this.people().get(id);
  }

  name(id: string | undefined): string {
    return this.person(id)?.name ?? 'Unbekannt';
  }

  role(id: string | undefined): Role | undefined {
    return id === undefined ? undefined : this.roles().get(id);
  }

  isEvil(role: Role): boolean {
    return this.roleSet()?.groups.find((g) => g.id === role.group)?.side === 'evil';
  }

  spaceName(id: string | undefined): string {
    if (id?.startsWith(CHAMBER_PREFIX)) {
      const owner = id.slice(CHAMBER_PREFIX.length);
      return owner === this.state()?.you.id ? 'Deine Kammer' : `Kammer von ${this.name(owner)}`;
    }
    return this.state()?.spaces.find((s) => s.id === id)?.name ?? '';
  }

  ngOnDestroy(): void {
    clearTimeout(this.retry);
    clearTimeout(this.errorTimer);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  private receive(message: ServerMessage): void {
    if (message.type === 'error') return this.showError(message.message);
    this.attempts = 0;
    this.status.set('open');
    if (message.set) this.roleSet.set(message.set);
    this.state.set(message.state);
  }
}
