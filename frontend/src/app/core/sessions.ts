import { Injectable } from '@angular/core';
import { TextError } from './core-text';
import { Text } from './i18n';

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
  token(room: RoomRef): string | null {
    return localStorage.getItem(key(room));
  }

  forget(room: RoomRef): void {
    localStorage.removeItem(key(room));
  }

  async create(name: string): Promise<RoomRef> {
    const session = await request<Session>('/api/rooms', { name });
    const room = { code: session.code };
    localStorage.setItem(key(room), session.token);
    return room;
  }

  /** Returns the token that identifies this person from now on. */
  async join(room: RoomRef, name: string): Promise<string> {
    const { token } = await request<Session>(`${roomUrl(room)}/players`, { name });
    localStorage.setItem(key(room), token);
    return token;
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
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new TextError({ key: 'common.unreachable' });
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { message?: Text } | null)?.message;
    throw new TextError(message ?? { key: 'common.unreachable' });
  }
  return data as T;
}

function key({ code }: RoomRef): string {
  return `lying-circles:${code}`;
}
