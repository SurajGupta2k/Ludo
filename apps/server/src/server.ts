/**
 * Ludo Magic Rooms — authoritative online room server (MVP).
 *
 * Original implementation. The server is the single source of truth:
 * clients send intentions only (roll / move / use_powerup / ...), the
 * server owns the dice (crypto RNG), validates every action through the
 * shared @ludo/engine, and broadcasts a full authoritative snapshot
 * (`room_state`) after every change. Snapshots are personalised per
 * recipient (`yourSeat`), so they are emitted per-socket, not to the
 * whole Socket.IO room channel.
 *
 * State is in-memory (rooms Map) for the MVP. Production next step:
 * Redis for the room registry/presence + sticky routing so a room lives
 * on one game-server process, Postgres for match history/results.
 *
 * Start rule (documented decision): the host may start when, after bot
 * fill (if enabled), at least 2 seats are filled and every human is
 * ready. The host seat is created ready=true (creating the room is the
 * host's ready signal; the host can toggle it off). A 4P room with
 * exactly 2 filled seats and botFill off starts as a 2P game: seats are
 * compacted to 0/1 (red/yellow) so room seats always line up 1:1 with
 * engine players. A 4P room with 3 filled seats and botFill off cannot
 * start (engine supports 2 or 4 players) — add a bot or a 4th player.
 */
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import express, { type Express } from 'express';
import cors from 'cors';
import { Server as SocketIoServer, type Socket } from 'socket.io';
import {
  GameError,
  applyMove,
  chooseBotToken,
  createGame,
  forfeitPlayer,
  rollDice,
  skipPlusOne,
  usePowerup,
  type Colour,
  type GameEvent,
  type GameState,
  type Mode,
  type PowerupType,
} from '@ludo/engine';

// ---------------------------------------------------------------- types

export interface RoomSettings {
  mode: Mode;
  playerCount: 2 | 4;
  turnTimerSeconds: number;
  botFill: boolean;
}

export interface SeatSnapshot {
  seat: number;
  name: string;
  avatar: string;
  colour: Colour;
  isBot: boolean;
  connected: boolean;
  ready: boolean;
}

export interface RoomSnapshot {
  room: {
    code: string;
    hostSeat: number;
    status: 'lobby' | 'playing' | 'finished';
    settings: RoomSettings;
    seats: (SeatSnapshot | null)[];
  };
  game: GameState | null;
  yourSeat: number;
}

interface SeatInternal extends SeatSnapshot {
  guestToken: string | null;
  socketId: string | null;
}

interface Room {
  code: string;
  hostSeat: number;
  status: 'lobby' | 'playing' | 'finished';
  settings: RoomSettings;
  seats: (SeatInternal | null)[];
  game: GameState | null;
  createdAt: number;
  lastActivityAt: number;
  turnTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
  /** Consecutive bot/auto steps without a human turn — loop guard. */
  botStepCount: number;
  /** guestToken -> recent successful actionIds (idempotency, last ~100). */
  actionIds: Map<string, string[]>;
  /** guestToken -> last chat timestamp (rate limit). */
  lastChatAt: Map<string, number>;
}

interface SocketData {
  code?: string;
  seat?: number;
  guestToken?: string;
  lastCreate?: { actionId: string; ack: Record<string, unknown> };
}

type Ack = (response: Record<string, unknown>) => void;
type Payload = Record<string, unknown>;

// ---------------------------------------------------------------- helpers

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const LOBBY_EXPIRY_MS = 2 * 60 * 60 * 1000;
const CHAT_MIN_INTERVAL_MS = 500;
const CHAT_MAX_LENGTH = 80;
const MAX_REMEMBERED_ACTIONS = 100;
const MAX_BOT_STEPS = 200;
const POWERUP_TYPES: PowerupType[] = ['plus_one', 'barrier', 'magic_dice'];

function coloursFor(playerCount: 2 | 4): Colour[] {
  return playerCount === 2 ? ['red', 'yellow'] : ['red', 'green', 'yellow', 'blue'];
}

/** Crypto RNG in [0, 1) for the engine. Clients never supply dice values. */
function secureRng(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function newGuestToken(): string {
  return randomBytes(24).toString('base64url');
}

function asPayload(value: unknown): Payload {
  return value && typeof value === 'object' ? (value as Payload) : {};
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().slice(0, 24) : '';
  return name || 'Guest';
}

function cleanAvatar(value: unknown): string {
  const avatar = typeof value === 'string' ? value.trim().slice(0, 16) : '';
  return avatar || '🙂';
}

function cleanCode(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function actionIdOf(payload: Payload): string | null {
  const id = payload.actionId;
  return typeof id === 'string' && id.length > 0 && id.length <= 128 ? id : null;
}

class ServerError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------- server

export interface LudoServer {
  app: Express;
  httpServer: HttpServer;
  io: SocketIoServer;
  rooms: Map<string, Room>;
  listen: (port?: number) => Promise<number>;
  close: () => Promise<void>;
}

export function createServer(): LudoServer {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const httpServer = createHttpServer(app);
  const io = new SocketIoServer(httpServer, {
    cors: { origin: true, methods: ['GET', 'POST'] },
  });

  const rooms = new Map<string, Room>();

  // ------------------------------------------------------------ room utils

  function generateCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
    throw new ServerError('server_busy', 'Could not allocate a room code, please retry.');
  }

  function clearRoomTimers(room: Room): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    if (room.botTimer) clearTimeout(room.botTimer);
    room.turnTimer = null;
    room.botTimer = null;
  }

  function deleteRoom(room: Room): void {
    clearRoomTimers(room);
    rooms.delete(room.code);
  }

  /** Fetch a room, expiring idle lobby rooms (2h) on access. */
  function getRoom(code: string): Room | null {
    const room = rooms.get(code);
    if (!room) return null;
    if (room.status === 'lobby' && Date.now() - room.lastActivityAt > LOBBY_EXPIRY_MS) {
      deleteRoom(room);
      return null;
    }
    return room;
  }

  function touch(room: Room): void {
    room.lastActivityAt = Date.now();
  }

  function snapshot(room: Room, yourSeat: number): RoomSnapshot {
    return {
      room: {
        code: room.code,
        hostSeat: room.hostSeat,
        status: room.status,
        settings: { ...room.settings },
        seats: room.seats.map((seat) =>
          seat
            ? {
                seat: seat.seat,
                name: seat.name,
                avatar: seat.avatar,
                colour: seat.colour,
                isBot: seat.isBot,
                connected: seat.connected,
                ready: seat.ready,
              }
            : null,
        ),
      },
      game: room.game ? (structuredClone(room.game) as GameState) : null,
      yourSeat,
    };
  }

  /** Broadcast personalised room_state to every connected human seat. */
  function broadcast(room: Room): void {
    for (const seat of room.seats) {
      if (seat && !seat.isBot && seat.socketId) {
        io.to(seat.socketId).emit('room_state', { snapshot: snapshot(room, seat.seat) });
      }
    }
  }

  function syncConnectedToGame(room: Room): void {
    if (!room.game) return;
    for (const seat of room.seats) {
      if (!seat) continue;
      const player = room.game.players[seat.seat];
      if (player) player.connected = seat.connected;
    }
  }

  /**
   * After any game mutation: derive room status, mirror connection flags,
   * broadcast, and (re)schedule the turn timer + bot driver.
   */
  function afterGameChange(room: Room): void {
    if (room.game) {
      room.status = room.game.phase === 'game_over' ? 'finished' : 'playing';
      syncConnectedToGame(room);
    }
    touch(room);
    broadcast(room);
    scheduleTurnTimer(room);
    scheduleBot(room);
  }

  // ------------------------------------------------------------ turn timer

  function scheduleTurnTimer(room: Room): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    room.turnTimer = null;
    const game = room.game;
    if (room.status !== 'playing' || !game || game.phase === 'game_over') return;
    if (game.turnDeadlineAt == null) return;
    const deadline = game.turnDeadlineAt;
    const seatAtSchedule = game.currentSeat;
    const delay = Math.max(0, deadline - Date.now());
    room.turnTimer = setTimeout(() => onTurnTimeout(room, seatAtSchedule, deadline), delay);
    room.turnTimer.unref?.();
  }

  function onTurnTimeout(room: Room, seat: number, deadline: number): void {
    room.turnTimer = null;
    if (rooms.get(room.code) !== room) return;
    const game = room.game;
    if (!game || room.status !== 'playing' || game.phase === 'game_over') return;
    // Stale timer (turn already moved on): just reschedule for the real deadline.
    if (game.currentSeat !== seat || game.turnDeadlineAt !== deadline) {
      scheduleTurnTimer(room);
      return;
    }
    try {
      const player = game.players[seat];
      const seatState = room.seats[seat];
      const isBotSeat = Boolean(seatState?.isBot || player?.isBot);
      if (!isBotSeat && player && !player.forfeited) {
        player.timeouts += 1;
        if (player.timeouts >= 3) {
          forfeitPlayer(game, seat, { now: Date.now() });
          if (seatState) seatState.connected = false;
          afterGameChange(room);
          return;
        }
      }
      autoAct(room, seat);
    } catch (err) {
      console.error(`[ludo] turn timeout handling failed in room ${room.code}:`, err);
      afterGameChange(room);
    }
  }

  /** One automatic action for a seat: roll / best move / skip plus-one. */
  function autoAct(room: Room, seat: number): void {
    const game = room.game;
    if (!game || game.phase === 'game_over') return;
    const now = Date.now();
    if (game.phase === 'waiting_for_roll') {
      rollDice(game, seat, { rng: secureRng, now });
    } else if (game.phase === 'waiting_for_move') {
      const tokenId = chooseBotToken(game, seat, secureRng) ?? game.legalTokenIds[0] ?? null;
      if (tokenId == null) {
        // Engine should auto-pass a roll with no legal moves; if we ever
        // land here there is no legal action to take, so stop rather than spin.
        console.error(`[ludo] no legal move to auto-play in room ${room.code} seat ${seat}`);
        broadcast(room);
        return;
      }
      applyMove(game, seat, tokenId, { rng: secureRng, now });
    } else if (game.phase === 'waiting_for_plus_one') {
      skipPlusOne(game, seat, { now });
    }
    afterGameChange(room);
  }

  // ------------------------------------------------------------------ bots

  function botDelayMs(): number {
    const raw = Number(process.env.BOT_DELAY_MS);
    if (Number.isFinite(raw) && raw >= 0) return Math.min(raw, 10_000);
    return 700;
  }

  function currentSeatNeedsBot(room: Room): number | null {
    const game = room.game;
    if (room.status !== 'playing' || !game || game.phase === 'game_over') return null;
    const seat = game.currentSeat;
    const seatState = room.seats[seat];
    const player = game.players[seat];
    if (!player) return null;
    // Bots act for themselves; a forfeited human's seat is auto-played so
    // the game can never stall waiting on someone who has left.
    if (seatState?.isBot || player.isBot || player.forfeited) return seat;
    return null;
  }

  function scheduleBot(room: Room): void {
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    const seat = currentSeatNeedsBot(room);
    if (seat == null) {
      room.botStepCount = 0;
      return;
    }
    room.botTimer = setTimeout(() => botStep(room, seat), botDelayMs());
    room.botTimer.unref?.();
  }

  function botStep(room: Room, seat: number): void {
    room.botTimer = null;
    if (rooms.get(room.code) !== room) return;
    const game = room.game;
    if (!game || game.currentSeat !== seat || currentSeatNeedsBot(room) !== seat) {
      scheduleBot(room);
      return;
    }
    if (room.botStepCount >= MAX_BOT_STEPS) {
      console.error(`[ludo] bot loop guard tripped in room ${room.code}`);
      return;
    }
    room.botStepCount += 1;
    const sequenceBefore = game.sequence;
    try {
      const now = Date.now();
      if (game.phase === 'waiting_for_roll') {
        // Barrier placement is optional for bots in the MVP; keep it simple.
        rollDice(game, seat, { rng: secureRng, now });
      } else if (game.phase === 'waiting_for_move') {
        const tokenId = chooseBotToken(game, seat, secureRng) ?? game.legalTokenIds[0] ?? null;
        if (tokenId == null) {
          console.error(`[ludo] bot has no legal move in room ${room.code} seat ${seat}`);
          broadcast(room);
          return;
        }
        applyMove(game, seat, tokenId, { rng: secureRng, now });
      } else if (game.phase === 'waiting_for_plus_one') {
        // Phase implies +1 is legal for the moved token; use it, else skip.
        try {
          usePowerup(game, seat, 'plus_one', { rng: secureRng, now });
        } catch {
          skipPlusOne(game, seat, { now });
        }
      }
    } catch (err) {
      console.error(`[ludo] bot step failed in room ${room.code}:`, err);
      broadcast(room);
      return;
    }
    if (game.sequence === sequenceBefore) {
      console.error(`[ludo] bot step made no progress in room ${room.code}; stopping bot driver`);
      broadcast(room);
      return;
    }
    // afterGameChange reschedules the bot driver, so bots keep acting
    // (one visible step per delay) until a human turn or game over.
    afterGameChange(room);
  }

  // ------------------------------------------------------------ seat utils

  function makeSeat(
    seat: number,
    colour: Colour,
    name: string,
    avatar: string,
    isBot: boolean,
    ready: boolean,
  ): SeatInternal {
    return {
      seat,
      name,
      avatar,
      colour,
      isBot,
      connected: true,
      ready,
      guestToken: isBot ? null : newGuestToken(),
      socketId: null,
    };
  }

  function bindSocket(socket: Socket, room: Room, seat: SeatInternal): void {
    const data = socket.data as SocketData;
    // If another socket currently holds this seat, drop it (reconnect race).
    if (seat.socketId && seat.socketId !== socket.id) {
      const old = io.sockets.sockets.get(seat.socketId);
      if (old) {
        const oldData = old.data as SocketData;
        oldData.code = undefined;
        oldData.seat = undefined;
        oldData.guestToken = undefined;
        old.leave(room.code);
        old.disconnect(true);
      }
    }
    seat.socketId = socket.id;
    seat.connected = true;
    data.code = room.code;
    data.seat = seat.seat;
    data.guestToken = seat.guestToken ?? undefined;
    socket.join(room.code);
    syncConnectedToGame(room);
  }

  /** Detach a socket from its room without freeing the seat (disconnect). */
  function detachSocket(socket: Socket, markDisconnected: boolean): void {
    const data = socket.data as SocketData;
    if (!data.code || data.seat == null) return;
    const room = rooms.get(data.code);
    const seat = room?.seats[data.seat];
    // Only the socket currently bound to the seat may mark it disconnected;
    // a replaced socket disconnecting late must not clobber the new binding.
    if (room && seat && seat.socketId === socket.id) {
      seat.socketId = null;
      if (markDisconnected) {
        seat.connected = false;
        syncConnectedToGame(room);
        touch(room);
        broadcast(room);
      }
    }
    socket.leave(data.code);
    data.code = undefined;
    data.seat = undefined;
    data.guestToken = undefined;
  }

  function boundRoom(socket: Socket): { room: Room; seat: SeatInternal } {
    const data = socket.data as SocketData;
    if (!data.code || data.seat == null) {
      throw new ServerError('not_in_room', 'Join or create a room first.');
    }
    const room = getRoom(data.code);
    const seat = room?.seats[data.seat];
    if (!room || !seat || seat.isBot || seat.guestToken !== data.guestToken) {
      throw new ServerError('not_in_room', 'Your seat in this room is no longer available.');
    }
    return { room, seat };
  }

  // ------------------------------------------------------------- idempotency

  function isDuplicate(room: Room, guestToken: string | null, actionId: string | null): boolean {
    if (!guestToken || !actionId) return false;
    return room.actionIds.get(guestToken)?.includes(actionId) ?? false;
  }

  function rememberAction(room: Room, guestToken: string | null, actionId: string | null): void {
    if (!guestToken || !actionId) return;
    const list = room.actionIds.get(guestToken) ?? [];
    list.push(actionId);
    while (list.length > MAX_REMEMBERED_ACTIONS) list.shift();
    room.actionIds.set(guestToken, list);
  }

  // ------------------------------------------------------------------- ack

  function ackOk(ack: Ack | undefined, data: Record<string, unknown> = {}): void {
    ack?.({ ok: true, ...data });
  }

  function ackError(socket: Socket, ack: Ack | undefined, err: unknown): void {
    let code = 'internal_error';
    let message = 'Something went wrong on the server.';
    if (err instanceof GameError || err instanceof ServerError) {
      code = err.code;
      message = err.message;
    } else {
      console.error('[ludo] unexpected error:', err);
    }
    socket.emit('error_message', { code, message });
    ack?.({ ok: false, error: { code, message } });
  }

  /** Wrap a handler so every event acks {ok,...} | {ok:false,error:{...}}. */
  function handle(
    socket: Socket,
    event: string,
    fn: (payload: Payload, ack: Ack | undefined) => void,
  ): void {
    socket.on(event, (rawPayload: unknown, rawAck?: unknown) => {
      const ack = typeof rawAck === 'function' ? (rawAck as Ack) : undefined;
      try {
        fn(asPayload(rawPayload), ack);
      } catch (err) {
        ackError(socket, ack, err);
      }
    });
  }

  // ------------------------------------------------------------------ HTTP

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'ludo-magic-rooms-server' });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const room = getRoom(cleanCode(req.params.code));
    if (!room) {
      res.status(404).json({
        ok: false,
        error: { code: 'room_not_found', message: 'That room code does not exist or has expired.' },
      });
      return;
    }
    const host = room.seats[room.hostSeat];
    res.json({
      code: room.code,
      status: room.status,
      mode: room.settings.mode,
      playerCount: room.settings.playerCount,
      joined: room.seats.filter(Boolean).length,
      hostName: host?.name ?? '',
    });
  });

  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Not found.' } });
  });

  // --------------------------------------------------------------- sockets

  io.on('connection', (socket) => {
    (socket.data as SocketData) = {};

    handle(socket, 'create_room', (payload, ack) => {
      const data = socket.data as SocketData;
      const actionId = actionIdOf(payload);
      // Retry of the same create on the same socket returns the same room.
      if (actionId && data.lastCreate?.actionId === actionId && data.code) {
        const existing = getRoom(data.code);
        if (existing && data.seat != null) {
          ackOk(ack, { ...data.lastCreate.ack, snapshot: snapshot(existing, data.seat) });
          return;
        }
      }
      if (payload.mode != null && payload.mode !== 'classic' && payload.mode !== 'magic') {
        throw new ServerError('invalid_settings', 'Mode must be classic or magic.');
      }
      const mode: Mode = payload.mode === 'magic' ? 'magic' : 'classic';
      if (payload.playerCount != null && payload.playerCount !== 2 && payload.playerCount !== 4) {
        throw new ServerError('invalid_settings', 'Player count must be 2 or 4.');
      }
      const playerCount: 2 | 4 = payload.playerCount === 4 ? 4 : 2;
      const rawTimer = Number(payload.turnTimerSeconds);
      const turnTimerSeconds = Number.isFinite(rawTimer)
        ? Math.min(180, Math.max(3, Math.round(rawTimer)))
        : 25;
      const settings: RoomSettings = {
        mode,
        playerCount,
        turnTimerSeconds,
        botFill: payload.botFill === true,
      };

      detachSocket(socket, true);
      const code = generateCode();
      const colours = coloursFor(playerCount);
      const seats: (SeatInternal | null)[] = Array.from({ length: playerCount }, () => null);
      // Host is seat 0 and starts ready (see start rule in the header).
      const host = makeSeat(0, colours[0], cleanName(payload.name), cleanAvatar(payload.avatar), false, true);
      seats[0] = host;
      const room: Room = {
        code,
        hostSeat: 0,
        status: 'lobby',
        settings,
        seats,
        game: null,
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
        turnTimer: null,
        botTimer: null,
        botStepCount: 0,
        actionIds: new Map(),
        lastChatAt: new Map(),
      };
      rooms.set(code, room);
      bindSocket(socket, room, host);
      const response = {
        code,
        seat: 0,
        guestToken: host.guestToken,
        snapshot: snapshot(room, 0),
      };
      if (actionId) data.lastCreate = { actionId, ack: { code, seat: 0, guestToken: host.guestToken } };
      ackOk(ack, response);
      broadcast(room);
    });

    handle(socket, 'join_room', (payload, ack) => {
      const code = cleanCode(payload.code);
      if (!code) throw new ServerError('room_not_found', 'Enter a room code.');
      const room = getRoom(code);
      if (!room) throw new ServerError('room_not_found', 'That room code does not exist or has expired.');

      const guestToken = typeof payload.guestToken === 'string' ? payload.guestToken : null;
      if (guestToken) {
        const existing = room.seats.find((s) => s && !s.isBot && s.guestToken === guestToken);
        if (existing) {
          // Reconnect: rebind the same seat, whatever the room status.
          const data = socket.data as SocketData;
          if (!(data.code === room.code && data.seat === existing.seat)) {
            detachSocket(socket, true);
          }
          if (typeof payload.name === 'string' && payload.name.trim()) existing.name = cleanName(payload.name);
          if (typeof payload.avatar === 'string' && payload.avatar.trim()) existing.avatar = cleanAvatar(payload.avatar);
          existing.connected = true;
          bindSocket(socket, room, existing);
          touch(room);
          ackOk(ack, {
            code: room.code,
            seat: existing.seat,
            guestToken: existing.guestToken,
            snapshot: snapshot(room, existing.seat),
          });
          broadcast(room);
          return;
        }
        if (room.status !== 'lobby') {
          throw new ServerError('game_already_started', 'That game has already started and your seat was not found.');
        }
        // Stale token in a lobby: fall through and join as a new guest.
      }

      if (room.status !== 'lobby') {
        throw new ServerError('game_already_started', 'That game has already started.');
      }
      const colours = coloursFor(room.settings.playerCount);
      const freeSeat = room.seats.findIndex((s) => s === null);
      if (freeSeat === -1) throw new ServerError('room_full', 'That room is full.');
      detachSocket(socket, true);
      const seat = makeSeat(
        freeSeat,
        colours[freeSeat],
        cleanName(payload.name),
        cleanAvatar(payload.avatar),
        false,
        false,
      );
      room.seats[freeSeat] = seat;
      bindSocket(socket, room, seat);
      touch(room);
      ackOk(ack, {
        code: room.code,
        seat: seat.seat,
        guestToken: seat.guestToken,
        snapshot: snapshot(room, seat.seat),
      });
      broadcast(room);
    });

    handle(socket, 'ready', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { snapshot: snapshot(room, seat.seat) });
        return;
      }
      if (room.status !== 'lobby') {
        throw new ServerError('invalid_action', 'You can only ready up in the lobby.');
      }
      seat.ready = payload.ready === true;
      rememberAction(room, seat.guestToken, actionId);
      touch(room);
      ackOk(ack, { snapshot: snapshot(room, seat.seat) });
      broadcast(room);
    });

    handle(socket, 'add_bot', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { snapshot: snapshot(room, seat.seat) });
        return;
      }
      if (seat.seat !== room.hostSeat) throw new ServerError('not_host', 'Only the host can add bots.');
      if (room.status !== 'lobby') throw new ServerError('invalid_action', 'Bots can only be added in the lobby.');
      const colours = coloursFor(room.settings.playerCount);
      const freeSeat = room.seats.findIndex((s) => s === null);
      if (freeSeat === -1) throw new ServerError('room_full', 'That room is full.');
      const botNumber = room.seats.filter((s) => s?.isBot).length + 1;
      room.seats[freeSeat] = makeSeat(freeSeat, colours[freeSeat], `Bot ${botNumber}`, '🤖', true, true);
      rememberAction(room, seat.guestToken, actionId);
      touch(room);
      ackOk(ack, { snapshot: snapshot(room, seat.seat) });
      broadcast(room);
    });

    handle(socket, 'remove_bot', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { snapshot: snapshot(room, seat.seat) });
        return;
      }
      if (seat.seat !== room.hostSeat) throw new ServerError('not_host', 'Only the host can remove bots.');
      if (room.status !== 'lobby') throw new ServerError('invalid_action', 'Bots can only be removed in the lobby.');
      const target = Number(payload.seat);
      const targetSeat = Number.isInteger(target) ? room.seats[target] : null;
      if (!targetSeat) throw new ServerError('seat_not_found', 'That seat is empty.');
      if (!targetSeat.isBot) throw new ServerError('not_a_bot', 'That seat is not a bot.');
      room.seats[target] = null;
      rememberAction(room, seat.guestToken, actionId);
      touch(room);
      ackOk(ack, { snapshot: snapshot(room, seat.seat) });
      broadcast(room);
    });

    handle(socket, 'start_game', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { snapshot: snapshot(room, seat.seat) });
        return;
      }
      if (seat.seat !== room.hostSeat) throw new ServerError('not_host', 'Only the host can start the game.');
      if (room.status !== 'lobby') throw new ServerError('invalid_action', 'The game has already started.');

      const filled = room.seats.filter(Boolean) as SeatInternal[];
      const filledAfterFill = room.settings.botFill ? room.settings.playerCount : filled.length;
      if (filledAfterFill < 2) {
        throw new ServerError('not_enough_players', 'You need at least 2 players (or enable bot fill) to start.');
      }
      if (!room.settings.botFill && filled.length === 3 && room.settings.playerCount === 4) {
        throw new ServerError('room_not_full', 'A 4-player game needs a 4th player or a bot.');
      }
      const unready = filled.filter((s) => !s.isBot && !s.ready);
      if (unready.length > 0) {
        throw new ServerError(
          'players_not_ready',
          `Waiting for ${unready.map((s) => s.name).join(', ')} to ready up.`,
        );
      }

      // All checks passed — now mutate. Bot fill first.
      if (room.settings.botFill) {
        const colours = coloursFor(room.settings.playerCount);
        room.seats.forEach((s, i) => {
          if (!s) {
            const botNumber = room.seats.filter((x) => x?.isBot).length + 1;
            room.seats[i] = makeSeat(i, colours[i], `Bot ${botNumber}`, '🤖', true, true);
          }
        });
      }

      // 4P room with exactly 2 filled seats (botFill off) starts as 2P:
      // compact seats to 0/1 red/yellow so seats align with engine players.
      let effectivePlayerCount: 2 | 4 = room.settings.playerCount;
      const occupied = room.seats.filter(Boolean) as SeatInternal[];
      if (occupied.length === 2 && room.settings.playerCount === 4) {
        effectivePlayerCount = 2;
        const colours = coloursFor(2);
        const compacted: (SeatInternal | null)[] = [null, null];
        occupied.forEach((s, i) => {
          if (s.seat === room.hostSeat) room.hostSeat = i;
          s.seat = i;
          s.colour = colours[i];
          compacted[i] = s;
          if (s.socketId) {
            const bound = io.sockets.sockets.get(s.socketId);
            if (bound) (bound.data as SocketData).seat = i;
          }
        });
        room.seats = compacted;
        room.settings = { ...room.settings, playerCount: 2 };
      }

      const players = (room.seats.filter(Boolean) as SeatInternal[])
        .slice()
        .sort((a, b) => a.seat - b.seat);
      if (players.length !== effectivePlayerCount) {
        throw new ServerError('room_not_full', 'Waiting for more players to join.');
      }
      room.game = createGame({
        matchId: randomUUID(),
        mode: room.settings.mode,
        playerCount: effectivePlayerCount,
        turnTimerSeconds: room.settings.turnTimerSeconds,
        players: players.map((s) => ({ name: s.name, isBot: s.isBot })),
        now: Date.now(),
      });
      room.status = 'playing';
      room.botStepCount = 0;
      syncConnectedToGame(room);
      rememberAction(room, seat.guestToken, actionId);
      ackOk(ack, { snapshot: snapshot(room, seat.seat) });
      afterGameChange(room);
    });

    // ------------------------------------------------------------ gameplay

    function gameAction(
      payload: Payload,
      ack: Ack | undefined,
      apply: (room: Room, seat: SeatInternal) => GameEvent[],
    ): void {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { snapshot: snapshot(room, seat.seat) });
        return;
      }
      if (room.status !== 'playing' || !room.game) {
        throw new ServerError('invalid_action', 'No game is in progress in this room.');
      }
      // Engine validates turn/phase/legality and throws GameError with a
      // stable code. The acting seat always comes from the socket binding,
      // never from the payload, and dice values are never accepted.
      const events = apply(room, seat);
      rememberAction(room, seat.guestToken, actionId);
      ackOk(ack, { snapshot: snapshot(room, seat.seat), events });
      afterGameChange(room);
    }

    handle(socket, 'roll', (payload, ack) => {
      gameAction(payload, ack, (room, seat) =>
        rollDice(room.game as GameState, seat.seat, { rng: secureRng, now: Date.now() }),
      );
    });

    handle(socket, 'move', (payload, ack) => {
      const tokenId = Number(payload.tokenId);
      if (!Number.isInteger(tokenId) || tokenId < 0 || tokenId > 3) {
        throw new ServerError('invalid_action', 'tokenId must be an integer between 0 and 3.');
      }
      gameAction(payload, ack, (room, seat) =>
        applyMove(room.game as GameState, seat.seat, tokenId, { rng: secureRng, now: Date.now() }),
      );
    });

    handle(socket, 'use_powerup', (payload, ack) => {
      const type = payload.type as PowerupType;
      if (!POWERUP_TYPES.includes(type)) {
        throw new ServerError('invalid_action', 'Unknown power-up type.');
      }
      const target =
        payload.targetGlobalSquare == null ? undefined : Number(payload.targetGlobalSquare);
      if (target !== undefined && (!Number.isInteger(target) || target < 0 || target > 51)) {
        throw new ServerError('invalid_action', 'targetGlobalSquare must be an integer between 0 and 51.');
      }
      gameAction(payload, ack, (room, seat) =>
        usePowerup(room.game as GameState, seat.seat, type, {
          targetGlobalSquare: target,
          rng: secureRng,
          now: Date.now(),
        }),
      );
    });

    handle(socket, 'skip_plus_one', (payload, ack) => {
      gameAction(payload, ack, (room, seat) =>
        skipPlusOne(room.game as GameState, seat.seat, { now: Date.now() }),
      );
    });

    // ---------------------------------------------------------------- chat

    handle(socket, 'chat', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, {});
        return;
      }
      const text = typeof payload.text === 'string' ? payload.text.trim() : '';
      if (text.length < 1) throw new ServerError('chat_empty', 'Message is empty.');
      if (text.length > CHAT_MAX_LENGTH) {
        throw new ServerError('chat_too_long', `Messages are limited to ${CHAT_MAX_LENGTH} characters.`);
      }
      const now = Date.now();
      const last = seat.guestToken ? room.lastChatAt.get(seat.guestToken) : undefined;
      if (last != null && now - last < CHAT_MIN_INTERVAL_MS) {
        throw new ServerError('rate_limited', 'You are sending messages too quickly.');
      }
      if (seat.guestToken) room.lastChatAt.set(seat.guestToken, now);
      rememberAction(room, seat.guestToken, actionId);
      touch(room);
      io.to(room.code).emit('chat_message', { seat: seat.seat, name: seat.name, text, at: now });
      ackOk(ack, {});
    });

    // ------------------------------------------------------- leave / rematch

    handle(socket, 'leave_room', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { code: room.code });
        return;
      }
      rememberAction(room, seat.guestToken, actionId);
      const data = socket.data as SocketData;
      data.lastCreate = undefined;

      if (room.status === 'playing' && room.game) {
        // In game: forfeit through the engine, keep the seat held.
        const player = room.game.players[seat.seat];
        if (player && !player.forfeited && room.game.phase !== 'game_over') {
          try {
            forfeitPlayer(room.game, seat.seat, { now: Date.now() });
          } catch (err) {
            console.error(`[ludo] forfeit on leave failed in room ${room.code}:`, err);
          }
        }
        seat.connected = false;
        seat.socketId = null;
        socket.leave(room.code);
        data.code = undefined;
        data.seat = undefined;
        data.guestToken = undefined;
        ackOk(ack, { code: room.code });
        afterGameChange(room);
        return;
      }

      // Lobby / finished: free the seat.
      const wasHost = seat.seat === room.hostSeat;
      room.seats[seat.seat] = null;
      socket.leave(room.code);
      data.code = undefined;
      data.seat = undefined;
      data.guestToken = undefined;
      ackOk(ack, { code: room.code });

      const remainingHumans = room.seats.filter((s) => s && !s.isBot) as SeatInternal[];
      if (remainingHumans.length === 0) {
        deleteRoom(room);
        return;
      }
      if (wasHost) {
        room.hostSeat = Math.min(...remainingHumans.map((s) => s.seat));
      }
      touch(room);
      broadcast(room);
    });

    handle(socket, 'rematch', (payload, ack) => {
      const { room, seat } = boundRoom(socket);
      const actionId = actionIdOf(payload);
      if (isDuplicate(room, seat.guestToken, actionId)) {
        ackOk(ack, { snapshot: snapshot(room, seat.seat) });
        return;
      }
      if (room.status !== 'finished') {
        throw new ServerError('game_not_finished', 'Rematch is available once the game has finished.');
      }
      clearRoomTimers(room);
      room.game = null;
      room.status = 'lobby';
      room.botStepCount = 0;
      for (const s of room.seats) {
        if (!s) continue;
        s.ready = s.isBot ? true : s.seat === seat.seat;
      }
      rememberAction(room, seat.guestToken, actionId);
      touch(room);
      ackOk(ack, { snapshot: snapshot(room, seat.seat) });
      broadcast(room);
    });

    handle(socket, 'sync_room', (payload, ack) => {
      const data = socket.data as SocketData;
      // Support resync after a reconnect that has not re-joined yet:
      // {code, guestToken} rebinds the seat exactly like join_room.
      if (!data.code && typeof payload.code === 'string' && typeof payload.guestToken === 'string') {
        const room = getRoom(cleanCode(payload.code));
        const seat = room?.seats.find(
          (s) => s && !s.isBot && s.guestToken === payload.guestToken,
        );
        if (room && seat) {
          seat.connected = true;
          bindSocket(socket, room, seat);
          touch(room);
          broadcast(room);
        }
      }
      const { room, seat } = boundRoom(socket);
      ackOk(ack, { snapshot: snapshot(room, seat.seat) });
    });

    socket.on('disconnect', () => {
      // Seat is held for reconnect with the guest token.
      detachSocket(socket, true);
    });
  });

  // -------------------------------------------------------------- lifecycle

  let listening = false;
  let closed = false;

  function listen(port: number = Number(process.env.PORT) || 4000): Promise<number> {
    return new Promise((resolve, reject) => {
      const onError = (err: Error) => reject(err);
      httpServer.once('error', onError);
      httpServer.listen(port, () => {
        httpServer.removeListener('error', onError);
        listening = true;
        const address = httpServer.address();
        resolve(typeof address === 'object' && address ? address.port : port);
      });
    });
  }

  function close(): Promise<void> {
    if (closed) return Promise.resolve();
    closed = true;
    for (const room of rooms.values()) clearRoomTimers(room);
    rooms.clear();
    return new Promise((resolve) => {
      // io.close() also closes the underlying HTTP server.
      io.close(() => resolve());
      if (!listening) {
        // io.close callback may not fire if never listened; don't hang tests.
        setTimeout(resolve, 50).unref?.();
      }
    });
  }

  return { app, httpServer, io, rooms, listen, close };
}

/** Create + listen. Used by src/index.ts (PORT env, default 4000). */
export async function startServer(port?: number): Promise<LudoServer> {
  const server = createServer();
  const actualPort = await server.listen(port);
  console.log(`[ludo] Ludo Magic Rooms server listening on port ${actualPort}`);
  return server;
}
