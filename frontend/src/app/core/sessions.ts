import { Injectable } from '@angular/core';
import { TextError } from './core-text';
import { Text } from './i18n';
import { readStorage, removeStorage, writeStorage } from './storage';

interface Session {
  code: string;
  token: string;
}

/** A room on this server. */
export interface RoomRef {
  code: string;
}

/** Creates and joins rooms, and remembers who this browser is in each of them. */
@Injectable({ providedIn: 'root' })
export class Sessions {
  private readonly memory = new Map<string, string>();

  token(room: RoomRef): string | null {
    const k = key(room);
    return readStorage(k) ?? this.memory.get(k) ?? null;
  }

  forget(room: RoomRef): void {
    const k = key(room);
    this.memory.delete(k);
    removeStorage(k);
  }

  async create(name: string): Promise<RoomRef> {
    const session = await request<Session>('/api/rooms', { name });
    const room = { code: session.code };
    this.remember(room, session.token);
    return room;
  }

  /** Returns the token that identifies this person from now on. */
  async join(room: RoomRef, name: string): Promise<string> {
    const { token } = await request<Session>(`${roomUrl(room)}/players`, { name });
    this.remember(room, token);
    return token;
  }

  private remember(room: RoomRef, token: string): void {
    const k = key(room);
    this.memory.set(k, token);
    writeStorage(k, token);
  }

  async isJoinable(room: RoomRef): Promise<boolean> {
    return (await request<{ joinable: boolean }>(roomUrl(room))).joinable;
  }
}

export function roomUrl({ code }: RoomRef): string {
  return `/api/rooms/${encodeURIComponent(code)}`;
}

/** The address of the page for a room. */
export function roomPath({ code }: RoomRef): string {
  return `/r/${encodeURIComponent(code)}`;
}

export async function request<T>(url: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new TextError({ key: 'common.unreachable' });
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const message = (data as { message?: Text } | null)?.message;
    throw new TextError(message ?? { key: 'common.unreachable' });
  }
  return data as T;
}

function key({ code }: RoomRef): string {
  return `lying-circles:room:${code}`;
}
