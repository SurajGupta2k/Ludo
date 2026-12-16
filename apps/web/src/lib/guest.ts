export interface Guest { name: string; avatar: string }
export interface RoomCred { guestToken: string; seat: number }

export const AVATARS = ['🦁','🐯','🐼','🦊','🐸','🦉','🐙','🦄','🐲','🤖','👑','⭐'];

const GUEST_KEY = 'ludo-guest';

export function loadGuest(): Guest {
  try {
    const raw = localStorage.getItem(GUEST_KEY);
    if (raw) {
      const g = JSON.parse(raw) as Partial<Guest>;
      if (typeof g.name === 'string' || typeof g.avatar === 'string') {
        return { name: g.name ?? '', avatar: g.avatar && AVATARS.includes(g.avatar) ? g.avatar : AVATARS[0] };
      }
    }
  } catch { /* ignore */ }
  return { name: '', avatar: AVATARS[0] };
}

export function saveGuest(g: Guest): void {
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(g)); } catch { /* ignore */ }
}

const roomKey = (code: string) => `ludo-room-${code.toUpperCase()}`;

export function loadRoomCred(code: string): RoomCred | null {
  try {
    const raw = localStorage.getItem(roomKey(code));
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<RoomCred>;
    if (typeof c.guestToken === 'string' && typeof c.seat === 'number') {
      return { guestToken: c.guestToken, seat: c.seat };
    }
  } catch { /* ignore */ }
  return null;
}

export function saveRoomCred(code: string, cred: RoomCred): void {
  try { localStorage.setItem(roomKey(code), JSON.stringify(cred)); } catch { /* ignore */ }
}

export function clearRoomCred(code: string): void {
  try { localStorage.removeItem(roomKey(code)); } catch { /* ignore */ }
}
