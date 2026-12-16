import type { Colour, GameState, Mode } from '@ludo/engine';

export interface SeatInfo {
  seat: number; name: string; avatar: string; colour: Colour;
  isBot: boolean; connected: boolean; ready: boolean;
}

export interface Snapshot {
  room: {
    code: string; hostSeat: number; status: 'lobby' | 'playing' | 'finished';
    settings: { mode: Mode; playerCount: 2 | 4; turnTimerSeconds: number; botFill: boolean };
    seats: (SeatInfo | null)[];
  };
  game: GameState | null;
  yourSeat: number;
}

export interface ChatMessage { seat: number; name: string; text: string; at: number }

export type Ack<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: { code: string; message: string } };

export interface JoinAck { code: string; seat: number; guestToken: string; snapshot: Snapshot }

export const COLOUR_LABEL: Record<Colour, string> = {
  red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue',
};
