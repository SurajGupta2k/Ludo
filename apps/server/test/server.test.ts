import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createServer, type LudoServer, type RoomSnapshot } from '../src/server.js';

process.env.BOT_DELAY_MS = '10';

let server: LudoServer;
let baseUrl: string;
const clients: TestClient[] = [];
let actionCounter = 0;

function nextActionId(): string {
  actionCounter += 1;
  return `test-action-${actionCounter}`;
}

interface AckResponse {
  ok: boolean;
  code?: string;
  seat?: number;
  guestToken?: string;
  snapshot?: RoomSnapshot;
  events?: unknown[];
  error?: { code: string; message: string };
}

class TestClient {
  socket: Socket;
  snapshot: RoomSnapshot | null = null;
  chatMessages: { seat: number; name: string; text: string; at: number }[] = [];

  constructor() {
    this.socket = ioClient(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    this.socket.on('room_state', (msg: { snapshot: RoomSnapshot }) => {
      this.snapshot = msg.snapshot;
    });
    this.socket.on('chat_message', (msg: { seat: number; name: string; text: string; at: number }) => {
      this.chatMessages.push(msg);
    });
    clients.push(this);
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('connect timeout')), 5000);
      this.socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      this.socket.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  emit(event: string, payload: Record<string, unknown> = {}): Promise<AckResponse> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`ack timeout for ${event}`)), 5000);
      this.socket.emit(event, { actionId: nextActionId(), ...payload }, (res: AckResponse) => {
        clearTimeout(timer);
        if (res?.snapshot) this.snapshot = res.snapshot;
        resolve(res);
      });
    });
  }

  async waitForSnapshot(
    predicate: (snap: RoomSnapshot) => boolean,
    timeoutMs = 5000,
  ): Promise<RoomSnapshot> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.snapshot && predicate(this.snapshot)) return this.snapshot;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(
      `waitForSnapshot timed out; last snapshot: ${JSON.stringify(this.snapshot)?.slice(0, 500)}`,
    );
  }

  async waitForChat(text: string, timeoutMs = 5000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.chatMessages.some((m) => m.text === text)) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`chat "${text}" not received; got ${JSON.stringify(this.chatMessages)}`);
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}

async function newClient(): Promise<TestClient> {
  const client = new TestClient();
  await client.connect();
  return client;
}

before(async () => {
  server = createServer();
  const port = await server.listen(0);
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  for (const client of clients) client.disconnect();
  await server.close();
});

test('health endpoint and unknown room 404', async () => {
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const missing = await fetch(`${baseUrl}/api/rooms/ZZZZZZ`);
  assert.equal(missing.status, 404);
});

test('two clients create/join, ready, start, roll, legal move, chat, reconnect', async () => {
  const host = await newClient();
  const created = await host.emit('create_room', {
    name: 'Host',
    avatar: '🦁',
    mode: 'classic',
    playerCount: 2,
    turnTimerSeconds: 60,
    botFill: false,
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.match(created.code ?? '', /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(created.seat, 0);
  assert.ok(created.guestToken);
  assert.equal(created.snapshot?.room.status, 'lobby');
  assert.equal(created.snapshot?.room.seats[0]?.colour, 'red');
  assert.equal(created.snapshot?.yourSeat, 0);

  const code = created.code as string;

  // Room info endpoint reflects the lobby.
  const infoRes = await fetch(`${baseUrl}/api/rooms/${code}`);
  assert.equal(infoRes.status, 200);
  const info = (await infoRes.json()) as Record<string, unknown>;
  assert.equal(info.code, code);
  assert.equal(info.status, 'lobby');
  assert.equal(info.mode, 'classic');
  assert.equal(info.playerCount, 2);
  assert.equal(info.joined, 1);
  assert.equal(info.hostName, 'Host');

  const guest = await newClient();
  const joined = await guest.emit('join_room', { code, name: 'Guest', avatar: '🐯' });
  assert.equal(joined.ok, true, JSON.stringify(joined));
  assert.equal(joined.seat, 1);
  assert.ok(joined.guestToken);
  assert.equal(joined.snapshot?.room.seats[1]?.colour, 'yellow');
  assert.equal(joined.snapshot?.yourSeat, 1);

  // Host sees the guest in the lobby broadcast.
  await host.waitForSnapshot((s) => s.room.seats[1]?.name === 'Guest');

  // Starting before the guest is ready is rejected.
  const earlyStart = await host.emit('start_game');
  assert.equal(earlyStart.ok, false);
  assert.equal(earlyStart.error?.code, 'players_not_ready');

  assert.equal((await guest.emit('ready', { ready: true })).ok, true);
  assert.equal((await host.emit('ready', { ready: true })).ok, true);

  // Only the host can start.
  const guestStart = await guest.emit('start_game');
  assert.equal(guestStart.ok, false);
  assert.equal(guestStart.error?.code, 'not_host');

  const started = await host.emit('start_game');
  assert.equal(started.ok, true, JSON.stringify(started));
  assert.equal(started.snapshot?.room.status, 'playing');
  assert.equal(started.snapshot?.game?.players.length, 2);
  assert.equal(started.snapshot?.game?.players[0]?.colour, 'red');
  assert.equal(started.snapshot?.game?.players[1]?.colour, 'yellow');
  assert.equal(started.snapshot?.game?.phase, 'waiting_for_roll');

  await guest.waitForSnapshot((s) => s.room.status === 'playing');

  // Rematch is not available mid-game (full rematch needs a finished game).
  const earlyRematch = await host.emit('rematch');
  assert.equal(earlyRematch.ok, false);
  assert.equal(earlyRematch.error?.code, 'game_not_finished');

  // Invalid actions: wrong seat rolls, move before roll.
  const bySeat = [host, guest];
  let snap = (await host.emit('sync_room')).snapshot as RoomSnapshot;
  const current = snap.game?.currentSeat as number;
  const wrongRoll = await bySeat[1 - current].emit('roll');
  assert.equal(wrongRoll.ok, false);
  assert.ok(wrongRoll.error?.code);
  const earlyMove = await bySeat[current].emit('move', { tokenId: 0 });
  assert.equal(earlyMove.ok, false);
  assert.ok(earlyMove.error?.code);

  // Play turns until someone makes a legal move. Tokens start in the yard,
  // so a legal move needs a 6 (or later a token already out); looping many
  // rolls makes "no legal move ever" vanishingly unlikely, and every roll
  // also asserts server dice are in 1..6 and phases stay consistent.
  let moved = false;
  let checkedIdempotency = false;
  for (let turn = 0; turn < 80 && !moved; turn++) {
    snap = (await host.emit('sync_room')).snapshot as RoomSnapshot;
    const game = snap.game;
    assert.ok(game, 'game exists');
    if (game.phase === 'game_over') break;
    if (game.phase === 'waiting_for_plus_one') {
      assert.equal((await bySeat[game.currentSeat].emit('skip_plus_one')).ok, true);
      continue;
    }
    if (game.phase === 'waiting_for_move') {
      // Shouldn't normally persist across syncs (we move right after rolling),
      // but handle it rather than assuming.
      assert.ok(game.legalTokenIds.length > 0);
      const res = await bySeat[game.currentSeat].emit('move', { tokenId: game.legalTokenIds[0] });
      assert.equal(res.ok, true, JSON.stringify(res));
      moved = true;
      break;
    }
    assert.equal(game.phase, 'waiting_for_roll');
    const roller = bySeat[game.currentSeat];
    const rollActionId = nextActionId();
    const sequenceBefore = game.sequence;
    const rolled = await roller.emit('roll', { actionId: rollActionId });
    assert.equal(rolled.ok, true, JSON.stringify(rolled));
    const afterRoll = rolled.snapshot?.game;
    assert.ok(afterRoll);
    assert.ok(afterRoll.sequence > sequenceBefore);
    if (afterRoll.diceValue != null) {
      assert.ok(afterRoll.diceValue >= 1 && afterRoll.diceValue <= 6, `dice ${afterRoll.diceValue}`);
    }

    if (!checkedIdempotency) {
      // Replaying the same actionId must not re-apply the roll.
      const duplicate = await roller.emit('roll', { actionId: rollActionId });
      assert.equal(duplicate.ok, true);
      assert.equal(duplicate.snapshot?.game?.sequence, afterRoll.sequence);
      checkedIdempotency = true;
    }

    if (afterRoll.phase === 'waiting_for_move') {
      assert.ok(afterRoll.legalTokenIds.length > 0, 'move phase has legal tokens');
      // An illegal token (if any exists) is rejected.
      const illegal = [0, 1, 2, 3].find((t) => !afterRoll.legalTokenIds.includes(t));
      if (illegal != null) {
        const bad = await roller.emit('move', { tokenId: illegal });
        assert.equal(bad.ok, false);
        assert.ok(bad.error?.code);
      }
      const seqBeforeMove = afterRoll.sequence;
      const moveRes = await roller.emit('move', { tokenId: afterRoll.legalTokenIds[0] });
      assert.equal(moveRes.ok, true, JSON.stringify(moveRes));
      assert.ok((moveRes.snapshot?.game?.sequence ?? 0) > seqBeforeMove);
      moved = true;
    }
    // Otherwise the roll had no legal move / turn passed: loop again.
  }
  assert.equal(moved, true, 'a legal move was made within 80 turns');
  assert.equal(checkedIdempotency, true);

  // Chat broadcast to the other client; empty / over-long chat rejected.
  const chatRes = await host.emit('chat', { text: '  Good luck!  ' });
  assert.equal(chatRes.ok, true);
  await guest.waitForChat('Good luck!');
  const emptyChat = await host.emit('chat', { text: '   ' });
  assert.equal(emptyChat.ok, false);
  const longChat = await guest.emit('chat', { text: 'x'.repeat(81) });
  assert.equal(longChat.ok, false);
  assert.equal(longChat.error?.code, 'chat_too_long');

  // Disconnect holds the seat; reconnect with guestToken rebinds it.
  const guestToken = joined.guestToken as string;
  guest.disconnect();
  await host.waitForSnapshot((s) => s.room.seats[1]?.connected === false);

  const reconnected = await newClient();
  const rejoined = await reconnected.emit('join_room', {
    code,
    name: 'Guest',
    avatar: '🐯',
    guestToken,
  });
  assert.equal(rejoined.ok, true, JSON.stringify(rejoined));
  assert.equal(rejoined.seat, 1);
  assert.equal(rejoined.snapshot?.yourSeat, 1);
  assert.equal(rejoined.snapshot?.room.seats[1]?.connected, true);
  assert.equal(rejoined.snapshot?.room.status, 'playing');
  assert.ok(rejoined.snapshot?.game, 'reconnect snapshot includes the game');
  await host.waitForSnapshot((s) => s.room.seats[1]?.connected === true);

  // A stranger cannot join a game already in progress.
  const stranger = await newClient();
  const lateJoin = await stranger.emit('join_room', { code, name: 'Late', avatar: '🦊' });
  assert.equal(lateJoin.ok, false);
  assert.equal(lateJoin.error?.code, 'game_already_started');
});

test('bot fill: host starts solo, bot takes its turns', async () => {
  const host = await newClient();
  const created = await host.emit('create_room', {
    name: 'Solo',
    avatar: '🦁',
    mode: 'magic',
    playerCount: 2,
    turnTimerSeconds: 60,
    botFill: true,
  });
  assert.equal(created.ok, true);
  const started = await host.emit('start_game');
  assert.equal(started.ok, true, JSON.stringify(started));
  assert.equal(started.snapshot?.room.seats[1]?.isBot, true);
  assert.equal(started.snapshot?.game?.players[1]?.isBot, true);

  // Drive the human seat; the bot (10ms delay in tests) must advance the
  // game on its own turns, so sequence keeps growing and play returns.
  let humanActions = 0;
  const deadline = Date.now() + 15000;
  while (humanActions < 6 && Date.now() < deadline) {
    const snap = (await host.emit('sync_room')).snapshot as RoomSnapshot;
    const game = snap.game;
    assert.ok(game);
    if (game.phase === 'game_over') break;
    if (game.currentSeat !== 0) {
      // Bot's turn: wait for it to hand play back (or finish).
      await host.waitForSnapshot(
        (s) => !s.game || s.game.currentSeat === 0 || s.game.phase === 'game_over',
        5000,
      );
      continue;
    }
    if (game.phase === 'waiting_for_roll') {
      assert.equal((await host.emit('roll')).ok, true);
      humanActions += 1;
    } else if (game.phase === 'waiting_for_move') {
      assert.ok(game.legalTokenIds.length > 0);
      assert.equal((await host.emit('move', { tokenId: game.legalTokenIds[0] })).ok, true);
      humanActions += 1;
    } else if (game.phase === 'waiting_for_plus_one') {
      assert.equal((await host.emit('skip_plus_one')).ok, true);
      humanActions += 1;
    }
  }
  assert.ok(humanActions >= 6, `human acted ${humanActions} times with bot interleaved`);
});

test('add/remove bot in lobby, leave frees seat, empty room is deleted', async () => {
  const host = await newClient();
  const created = await host.emit('create_room', {
    name: 'Host4',
    avatar: '🦁',
    mode: 'classic',
    playerCount: 4,
    turnTimerSeconds: 25,
    botFill: false,
  });
  assert.equal(created.ok, true);
  const code = created.code as string;
  assert.equal(created.snapshot?.room.seats.length, 4);
  assert.deepEqual(
    created.snapshot?.room.seats.map((s) => s?.colour ?? null),
    ['red', null, null, null],
  );

  const guest = await newClient();
  const joined = await guest.emit('join_room', { code, name: 'Guest4', avatar: '🐯' });
  assert.equal(joined.seat, 1);
  assert.equal(joined.snapshot?.room.seats[1]?.colour, 'green');

  // Non-host cannot add bots; host can add and remove.
  assert.equal((await guest.emit('add_bot')).error?.code, 'not_host');
  const added = await host.emit('add_bot');
  assert.equal(added.ok, true);
  assert.equal(added.snapshot?.room.seats[2]?.isBot, true);
  assert.equal(added.snapshot?.room.seats[2]?.colour, 'yellow');
  assert.equal(added.snapshot?.room.seats[2]?.ready, true);

  const removed = await host.emit('remove_bot', { seat: 2 });
  assert.equal(removed.ok, true);
  assert.equal(removed.snapshot?.room.seats[2], null);
  const removeHuman = await host.emit('remove_bot', { seat: 1 });
  assert.equal(removeHuman.ok, false);
  assert.equal(removeHuman.error?.code, 'not_a_bot');

  // Guest leaves the lobby: seat freed, room info drops to 1 joined.
  assert.equal((await guest.emit('leave_room')).ok, true);
  await host.waitForSnapshot((s) => s.room.seats[1] === null);
  const info = (await (await fetch(`${baseUrl}/api/rooms/${code}`)).json()) as Record<string, unknown>;
  assert.equal(info.joined, 1);

  // Host leaves: no humans remain, room is deleted.
  assert.equal((await host.emit('leave_room')).ok, true);
  const gone = await fetch(`${baseUrl}/api/rooms/${code}`);
  assert.equal(gone.status, 404);
});

test('host leaving lobby transfers host to next human', async () => {
  const host = await newClient();
  const created = await host.emit('create_room', {
    name: 'First',
    avatar: '🦁',
    mode: 'classic',
    playerCount: 2,
    turnTimerSeconds: 25,
    botFill: false,
  });
  const code = created.code as string;
  const guest = await newClient();
  await guest.emit('join_room', { code, name: 'Second', avatar: '🐯' });

  assert.equal((await host.emit('leave_room')).ok, true);
  const snap = await guest.waitForSnapshot((s) => s.room.hostSeat === 1);
  assert.equal(snap.room.seats[0], null);
  assert.equal(snap.room.seats[1]?.name, 'Second');

  assert.equal((await guest.emit('leave_room')).ok, true);
  assert.equal((await fetch(`${baseUrl}/api/rooms/${code}`)).status, 404);
});

test('leave during game forfeits, then rematch resets to lobby and can restart', async () => {
  const host = await newClient();
  const created = await host.emit('create_room', {
    name: 'RematchHost',
    avatar: '🦁',
    mode: 'classic',
    playerCount: 2,
    turnTimerSeconds: 60,
    botFill: false,
  });
  const code = created.code as string;
  const guest = await newClient();
  const joined = await guest.emit('join_room', { code, name: 'RematchGuest', avatar: '🐯' });
  await guest.emit('ready', { ready: true });
  assert.equal((await host.emit('start_game')).ok, true);

  // Guest leaves mid-game: engine forfeit ends a 2P game, host wins.
  assert.equal((await guest.emit('leave_room')).ok, true);
  const finished = await host.waitForSnapshot((s) => s.room.status === 'finished');
  assert.equal(finished.game?.phase, 'game_over');
  assert.equal(finished.game?.winnerSeat, 0);
  assert.equal(finished.game?.players[1]?.forfeited, true);
  assert.equal(finished.room.seats[1]?.connected, false);

  // Rematch: back to lobby, game cleared, requester ready, other not.
  const rematch = await host.emit('rematch');
  assert.equal(rematch.ok, true, JSON.stringify(rematch));
  assert.equal(rematch.snapshot?.room.status, 'lobby');
  assert.equal(rematch.snapshot?.game, null);
  assert.equal(rematch.snapshot?.room.seats[0]?.ready, true);
  assert.equal(rematch.snapshot?.room.seats[1]?.ready, false);

  // Guest reconnects with the same token, readies, host restarts.
  const rejoined = await guest.emit('join_room', {
    code,
    name: 'RematchGuest',
    avatar: '🐯',
    guestToken: joined.guestToken,
  });
  assert.equal(rejoined.ok, true, JSON.stringify(rejoined));
  assert.equal(rejoined.seat, 1);
  await guest.emit('ready', { ready: true });
  const restarted = await host.emit('start_game');
  assert.equal(restarted.ok, true, JSON.stringify(restarted));
  assert.equal(restarted.snapshot?.room.status, 'playing');
  assert.equal(restarted.snapshot?.game?.players[1]?.forfeited, false);
});

test('turn timer auto-acts and counts a timeout', async () => {
  const host = await newClient();
  const created = await host.emit('create_room', {
    name: 'TimerHost',
    avatar: '🦁',
    mode: 'classic',
    playerCount: 2,
    turnTimerSeconds: 3,
    botFill: false,
  });
  const guest = await newClient();
  await guest.emit('join_room', { code: created.code, name: 'TimerGuest', avatar: '🐯' });
  await guest.emit('ready', { ready: true });
  const started = await host.emit('start_game');
  assert.equal(started.ok, true);
  const sequenceAtStart = started.snapshot?.game?.sequence ?? 0;

  // Host (seat 0, first turn) does nothing: after ~3s the server must
  // auto-roll for them and record one timeout.
  const snap = await host.waitForSnapshot(
    (s) => (s.game?.players[0]?.timeouts ?? 0) >= 1,
    8000,
  );
  assert.ok((snap.game?.sequence ?? 0) > sequenceAtStart);
});
