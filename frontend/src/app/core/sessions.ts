import { Injectable } from '@angular/core';

interface Session {
  code: string;
  token: string;
}

/** Creates and joins rooms, and remembers who this browser is in each of them. */
@Injectable({ providedIn: 'root' })
export class Sessions {
  token(code: string): string | null {
    return localStorage.getItem(key(code));
  }

  forget(code: string): void {
    localStorage.removeItem(key(code));
  }

  async create(name: string): Promise<Session> {
    return this.save(await request<Session>('/api/rooms', { name }));
  }

  async join(code: string, name: string): Promise<Session> {
    return this.save(await request<Session>(`${roomUrl(code)}/players`, { name }));
  }

  async isJoinable(code: string): Promise<boolean> {
    return (await request<{ joinable: boolean }>(roomUrl(code))).joinable;
  }

  private save(session: Session): Session {
    localStorage.setItem(key(session.code), session.token);
    return session;
  }
}

export function roomUrl(code: string): string {
  return `/api/rooms/${encodeURIComponent(code)}`;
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
    throw new Error('Der Server ist gerade nicht erreichbar.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { message?: string } | null)?.message;
    throw new Error(message ?? 'Der Server ist gerade nicht erreichbar.');
  }
  return data as T;
}

function key(code: string): string {
  return `lying-circles:${code}`;
}
