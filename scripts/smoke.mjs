#!/usr/bin/env node
/**
 * Smoke test for Ludo Magic Rooms (Agent 5 — QA/DevOps).
 *
 * Assumes the game server is ALREADY running. It does not start anything.
 *
 *   SMOKE_SERVER_URL  default http://localhost:4000
 *   SMOKE_WEB_URL     default http://localhost:5173
 *   SMOKE_SKIP_WEB=1  skip the web check entirely
 *
 * The web check is optional: if SMOKE_WEB_URL was not set explicitly and the
 * web app is unreachable, that step is reported as SKIP (not FAIL), so this
 * script can be run against the server alone. If SMOKE_WEB_URL is set
 * explicitly, an unreachable/wrong web app is a FAIL.
 *
 * Flow: GET /health -> create 2P classic room (botFill) -> second client
 * joins by code -> both ready -> host starts -> invalid action by the
 * non-current player is rejected -> current player rolls (looping over
 * turns until a legal move exists) and moves -> chat is delivered ->
 * second client disconnects and reconnects with its guestToken and gets
 * the same seat + a snapshot -> GET /api/rooms/:code -> optional web GET /.
 *
 * Prints PASS/FAIL/SKIP per step, exits non-zero on any FAIL, always
 * closes sockets, and is hard-capped well under 30s.
 */
import { io } from 'socket.io-client';

const SERVER_URL = (process.env.SMOKE_SERVER_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const WEB_URL_EXPLICIT = process.env.SMOKE_WEB_URL !== undefined;
const WEB_URL = (process.env.SMOKE_WEB_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const SKIP_WEB = process.env.SMOKE_SKIP_WEB === '1';

const GLOBAL_TIMEOUT_MS = 28_000;
const STEP_TIMEOUT_MS = 6_000;

const results = [];
const sockets = [];
let actionCounter = 0;

function actionId() {
  actionCounter += 1;
  return `smoke-${Date.now()}-${actionCounter}-${Math.random().toString(36).slice(2, 8)}`;
}

function record(status, name, detail = '') {
  results.push({ status, name, detail });
  console.log(`${status.padEnd(4)} ${name}${detail ? ` — ${detail}` : ''}`);
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function step(name, fn, timeoutMs = STEP_TIMEOUT_MS) {
  try {
    const detail = await withTimeout(fn(), timeoutMs, `step "${name}" timed out`);
    record('PASS', name, typeof detail === 'string' ? detail : '');
    return detail;
  } catch (err) {
    record('FAIL', name, err?.message ?? String(err));
    throw err;
  }
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function httpGet(url, ms = 4_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, text, json };
  } finally {
    clearTimeout(timer);
  }
}

function connect(label) {
  const socket = io(SERVER_URL, {
    transports: ['websocket', 'polling'],
    reconnection: false,
    timeout: 5_000,
    forceNew: true,
  });
  socket.data = { label, latestSnapshot: null };
  socket.on('room_state', (payload) => {
    // Broadcast shape per CONTRACTS.md: { snapshot }. Be liberal.
    socket.data.latestSnapshot = payload?.snapshot ?? payload ?? null;
  });
  sockets.push(socket);
  return socket;
}

function waitConnect(socket) {
  if (socket.connected) return Promise.resolve();
  return withTimeout(
    new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', (err) => reject(new Error(`connect_error: ${err.message}`)));
    }),
    5_000,
    `socket ${socket.data.label} did not connect to ${SERVER_URL}`,
  );
}

function emitAck(socket, event, payload = {}, ms = 5_000) {
  return withTimeout(
    new Promise((resolve) => {
      socket.emit(event, { ...payload, actionId: actionId() }, (ack) => resolve(ack ?? {}));
    }),
    ms,
    `no ack for "${event}" from ${socket.data.label}`,
  );
}

function snapshotOf(ack) {
  return ack?.snapshot ?? null;
}

function remember(socket, ack) {
  const snap = snapshotOf(ack);
  if (snap) socket.data.latestSnapshot = snap;
  return snap;
}

async function sync(socket) {
  const ack = await emitAck(socket, 'sync_room', {});
  assert(ack.ok !== false, `sync_room rejected: ${JSON.stringify(ack.error ?? ack)}`);
  const snap = remember(socket, ack) ?? socket.data.latestSnapshot;
  assert(snap, 'sync_room returned no snapshot');
  return snap;
}

async function waitForSnapshot(socket, predicate, description, ms = 5_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const snap = socket.data.latestSnapshot;
    if (snap && predicate(snap)) return snap;
    if (Date.now() > deadline) {
      // One authoritative resync before giving up (broadcast may have raced us).
      const fresh = await sync(socket).catch(() => null);
      if (fresh && predicate(fresh)) return fresh;
      throw new Error(`timed out waiting for ${description}; last snapshot: ${JSON.stringify(snap)?.slice(0, 400)}`);
    }
    await sleep(50);
  }
}

async function main() {
  console.log(`Smoke: server=${SERVER_URL} web=${SKIP_WEB ? '(skipped)' : WEB_URL}`);

  await step('GET /health', async () => {
    const { status, json, text } = await httpGet(`${SERVER_URL}/health`);
    assert(status === 200, `expected 200, got ${status}: ${text.slice(0, 200)}`);
    assert(json?.ok === true, `expected {ok:true}, got ${text.slice(0, 200)}`);
    return 'server healthy';
  });

  const host = connect('host');
  const guest = connect('guest');
  await step('both clients connect', async () => {
    await Promise.all([waitConnect(host), waitConnect(guest)]);
    return `host=${host.id} guest=${guest.id}`;
  });

  let code;
  let hostSeat;
  let guestSeat;
  let guestToken;

  await step('host creates 2P classic room (botFill=true)', async () => {
    const ack = await emitAck(host, 'create_room', {
      name: 'SmokeHost',
      avatar: 'A',
      mode: 'classic',
      playerCount: 2,
      turnTimerSeconds: 45,
      botFill: true,
    });
    assert(ack.ok === true, `create_room rejected: ${JSON.stringify(ack.error ?? ack)}`);
    const snap = remember(host, ack);
    code = ack.code ?? snap?.room?.code;
    hostSeat = ack.seat ?? snap?.yourSeat;
    assert(typeof code === 'string' && code.length >= 4, `no room code in ack: ${JSON.stringify(ack).slice(0, 300)}`);
    assert(typeof hostSeat === 'number', `no host seat in ack: ${JSON.stringify(ack).slice(0, 300)}`);
    assert(typeof ack.guestToken === 'string' && ack.guestToken.length > 0, 'no guestToken in create ack');
    assert(snap?.room, 'create ack missing snapshot.room');
    return `code=${code} hostSeat=${hostSeat}`;
  });

  await step('second client joins with code', async () => {
    const ack = await emitAck(guest, 'join_room', { code, name: 'SmokeGuest', avatar: 'B' });
    assert(ack.ok === true, `join_room rejected: ${JSON.stringify(ack.error ?? ack)}`);
    const snap = remember(guest, ack);
    guestSeat = ack.seat ?? snap?.yourSeat;
    guestToken = ack.guestToken;
    assert(typeof guestSeat === 'number' && guestSeat !== hostSeat, `bad guest seat: ${guestSeat}`);
    assert(typeof guestToken === 'string' && guestToken.length > 0, 'no guestToken in join ack');
    const seats = snap?.room?.seats ?? [];
    assert(seats.filter(Boolean).length >= 2, `expected >=2 occupied seats, got ${JSON.stringify(seats)}`);
    return `guestSeat=${guestSeat}`;
  });

  await step('both ready, host starts game', async () => {
    for (const [sock, label] of [[host, 'host'], [guest, 'guest']]) {
      const ack = await emitAck(sock, 'ready', { ready: true });
      assert(ack.ok === true, `${label} ready rejected: ${JSON.stringify(ack.error ?? ack)}`);
      remember(sock, ack);
    }
    const ack = await emitAck(host, 'start_game', {});
    assert(ack.ok === true, `start_game rejected: ${JSON.stringify(ack.error ?? ack)}`);
    remember(host, ack);
    return 'started';
  });

  await step('game state arrives (playing, game snapshot present)', async () => {
    const snap = await waitForSnapshot(
      host,
      (s) => s?.room?.status === 'playing' && s?.game && Array.isArray(s.game.players),
      'playing snapshot with game',
    );
    assert(snap.game.players.length === 2, `expected 2 players, got ${snap.game.players.length}`);
    assert(typeof snap.game.currentSeat === 'number', 'game.currentSeat missing');
    assert(snap.game.phase === 'waiting_for_roll', `expected waiting_for_roll, got ${snap.game.phase}`);
    return `currentSeat=${snap.game.currentSeat} phase=${snap.game.phase}`;
  });

  const bySeat = () => new Map([[hostSeat, host], [guestSeat, guest]]);

  await step('invalid action rejected (non-current player rolls)', async () => {
    const snap = await sync(host);
    const current = snap.game.currentSeat;
    const otherSeat = current === hostSeat ? guestSeat : hostSeat;
    const other = bySeat().get(otherSeat);
    assert(other, `no socket for non-current seat ${otherSeat}`);
    const ack = await emitAck(other, 'roll', {});
    assert(ack.ok === false, `expected ok:false for out-of-turn roll, got ${JSON.stringify(ack).slice(0, 300)}`);
    return `seat ${otherSeat} roll rejected (${ack.error?.code ?? 'no code'})`;
  });

  await step('current player rolls and moves a legal token', async () => {
    // Dice are random: at game start only a 6 leaves the yard, so loop over
    // turns (server auto-passes when there is no legal move) until a move
    // is possible. 60 rolls makes "never rolled a 6" ~ (5/6)^60 ~= 0.002%.
    // (Observed in practice: a 24-roll cap failed once on pure dice luck.)
    const MAX_ROLLS = 60;
    for (let attempt = 1; attempt <= MAX_ROLLS; attempt += 1) {
      let snap = await sync(host);
      let game = snap.game;
      assert(game, 'snapshot lost its game mid-smoke');
      if (game.phase === 'game_over') throw new Error('game ended before any move (unexpected)');
      if (game.phase === 'waiting_for_plus_one') {
        const sock = bySeat().get(game.currentSeat);
        const ack = await emitAck(sock, 'skip_plus_one', {});
        assert(ack.ok === true, `skip_plus_one rejected: ${JSON.stringify(ack.error ?? ack)}`);
        continue;
      }
      if (game.phase === 'waiting_for_move') {
        // e.g. a previous roll already happened; just move below.
      } else {
        const roller = bySeat().get(game.currentSeat);
        assert(roller, `no socket for current seat ${game.currentSeat} (bot seat?)`);
        const ack = await emitAck(roller, 'roll', {});
        assert(ack.ok === true, `roll by seat ${game.currentSeat} rejected: ${JSON.stringify(ack.error ?? ack)}`);
        remember(roller, ack);
        await sleep(60); // let room_state broadcast land
        snap = await sync(host);
        game = snap.game;
      }
      const legal = game.legalTokenIds ?? [];
      if (game.phase === 'waiting_for_move' && legal.length > 0) {
        const mover = bySeat().get(game.currentSeat);
        const tokenId = legal[0];
        const before = game.players.find((p) => p.seat === game.currentSeat)?.tokens?.[tokenId];
        const ack = await emitAck(mover, 'move', { tokenId });
        assert(ack.ok === true, `move token ${tokenId} rejected: ${JSON.stringify(ack.error ?? ack)}`);
        remember(mover, ack);
        await sleep(60);
        const after = (await sync(host)).game;
        const afterPos = after.players.find((p) => p.seat === game.currentSeat)?.tokens?.[tokenId]
          ?? after.players.flatMap((p) => p.tokens)[tokenId];
        return `moved seat ${game.currentSeat} token ${tokenId} (dice=${game.diceValue}, ${before} -> ${afterPos}) after ${attempt} roll(s)`;
      }
      // No legal move this turn; server should have passed the turn. Loop.
      await sleep(30);
    }
    throw new Error(`no legal move appeared in ${MAX_ROLLS} rolls (dice luck or stuck turn)`);
  }, 18_000);

  await step('chat message received by other client', async () => {
    const text = `smoke hello ${Date.now()}`;
    const received = withTimeout(
      new Promise((resolve) => {
        const handler = (msg) => {
          if (msg?.text === text) {
            guest.off('chat_message', handler);
            resolve(msg);
          }
        };
        guest.on('chat_message', handler);
      }),
      4_000,
      'guest never received chat_message',
    );
    const ack = await emitAck(host, 'chat', { text });
    assert(ack.ok === true, `chat rejected: ${JSON.stringify(ack.error ?? ack)}`);
    const msg = await received;
    assert(msg.seat === hostSeat || msg.name === 'SmokeHost', `chat from unexpected sender: ${JSON.stringify(msg)}`);
    return `guest received "${text}"`;
  });

  await step('disconnect + reconnect with guestToken restores same seat', async () => {
    guest.disconnect();
    await sleep(400); // let the server register the disconnect / hold the seat
    const guest2 = connect('guest-reconnected');
    await waitConnect(guest2);
    const ack = await emitAck(guest2, 'join_room', {
      code, name: 'SmokeGuest', avatar: 'B', guestToken,
    });
    assert(ack.ok === true, `rejoin rejected: ${JSON.stringify(ack.error ?? ack)}`);
    const snap = remember(guest2, ack);
    const seat = ack.seat ?? snap?.yourSeat;
    assert(seat === guestSeat, `expected same seat ${guestSeat}, got ${seat}`);
    assert(snap?.room?.code === code, `snapshot room code mismatch: ${snap?.room?.code} != ${code}`);
    assert(snap?.game, 'reconnect snapshot missing game state');
    if (snap.yourSeat !== undefined) assert(snap.yourSeat === guestSeat, `snapshot.yourSeat=${snap.yourSeat}, expected ${guestSeat}`);
    // Swap the live guest socket so cleanup closes the right one.
    sockets.splice(sockets.indexOf(guest), 1);
    return `seat ${seat} restored, game phase=${snap.game.phase}`;
  });

  await step('GET /api/rooms/:code', async () => {
    const { status, json, text } = await httpGet(`${SERVER_URL}/api/rooms/${encodeURIComponent(code)}`);
    assert(status === 200, `expected 200, got ${status}: ${text.slice(0, 200)}`);
    assert(json?.code === code, `code mismatch: ${JSON.stringify(json)}`);
    assert(json?.mode === 'classic', `mode mismatch: ${JSON.stringify(json)}`);
    assert(json?.playerCount === 2, `playerCount mismatch: ${JSON.stringify(json)}`);
    assert(typeof json?.status === 'string', `status missing: ${JSON.stringify(json)}`);
    return JSON.stringify(json);
  });

  // Optional web check — handled outside step() so "unreachable" can be SKIP.
  if (SKIP_WEB) {
    record('SKIP', 'GET web /', 'SMOKE_SKIP_WEB=1');
  } else {
    try {
      const { status, text } = await httpGet(`${WEB_URL}/`);
      assert(status === 200, `expected 200, got ${status}`);
      assert(/id=["']root["']/.test(text), 'web HTML missing root div (id="root")');
      assert(/<title>[^<]*ludo/i.test(text), 'web HTML title does not mention Ludo');
      record('PASS', 'GET web /', `${WEB_URL}/ 200 with root div + Ludo title`);
    } catch (err) {
      const unreachable = /fetch failed|ECONNREFUSED|aborted|AbortError/i.test(err?.message ?? '');
      if (unreachable && !WEB_URL_EXPLICIT) {
        record('SKIP', 'GET web /', `web not reachable at ${WEB_URL} (set SMOKE_WEB_URL to require it)`);
      } else {
        record('FAIL', 'GET web /', err?.message ?? String(err));
        throw err;
      }
    }
  }
}

const globalTimer = setTimeout(() => {
  console.error(`FAIL global timeout (${GLOBAL_TIMEOUT_MS}ms) — aborting smoke`);
  for (const s of sockets) { try { s.disconnect(); } catch { /* noop */ } }
  process.exit(1);
}, GLOBAL_TIMEOUT_MS);

let exitCode = 0;
try {
  await main();
} catch {
  exitCode = 1; // the failing step already printed its FAIL line
} finally {
  clearTimeout(globalTimer);
  for (const s of sockets) { try { s.disconnect(); } catch { /* noop */ } }
}

const failed = results.filter((r) => r.status === 'FAIL').length;
const passed = results.filter((r) => r.status === 'PASS').length;
const skipped = results.filter((r) => r.status === 'SKIP').length;
console.log(`\nSmoke summary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
process.exit(exitCode || failed > 0 ? 1 : 0);
