import { io, type Socket } from 'socket.io-client';
import type { Ack } from './types';

export const SOCKET_URL: string =
  (import.meta.env.VITE_SOCKET_URL as string | undefined) ?? 'http://localhost:4000';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, { autoConnect: false, transports: ['websocket', 'polling'] });
  }
  return socket;
}

/** Emit with an ack callback; resolves with the server ack (never rejects on server error). */
export function emitAck<T = Record<string, unknown>>(
  event: string,
  payload: Record<string, unknown> = {},
): Promise<Ack<T>> {
  const s = getSocket();
  if (!s.connected) s.connect();
  const actionId = crypto.randomUUID();
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: { code: 'timeout', message: 'Server did not respond. Check your connection and try again.' } });
      }
    }, 10000);
    s.emit(event, { ...payload, actionId }, (ack: Ack<T>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ack ?? { ok: false, error: { code: 'no_ack', message: 'No response from server.' } });
    });
  });
}
