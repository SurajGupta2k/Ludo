// Ludo Magic Rooms — shared game engine (original implementation).
// Pure TypeScript, no runtime dependencies. The same engine runs on the
// authoritative server, in bots, and locally for play-vs-computer.
//
// Token progress: -1 yard, 0 start, 1..50 shared track, 51..55 home column,
// 56 finished. All mutating functions mutate `state`, increment `sequence`,
// set `lastEvent`, and return the events that happened. Invalid actions
// throw GameError with a stable `code` and leave the state untouched.

export type Colour = 'red' | 'green' | 'yellow' | 'blue';
export type Mode = 'classic' | 'magic';
export type PowerupType = 'plus_one' | 'barrier' | 'magic_dice';
export type Phase =
  | 'waiting_for_roll'
  | 'waiting_for_move'
  | 'waiting_for_plus_one'
  | 'game_over';

export interface GameConfig {
  mode: Mode;
  playerCount: 2 | 4;
  turnTimerSeconds: number;
}

export interface PlayerState {
  seat: number;
  colour: Colour;
  name: string;
  isBot: boolean;
  connected: boolean;
  tokens: number[];
  powerups: PowerupType[];
  captures: number;
  finishedRank: number | null;
  timeouts: number;
  forfeited: boolean;
}

export interface Barrier {
  id: string;
  ownerSeat: number;
  globalSquare: number;
  roundsLeft: number;
}

export interface GameState {
  matchId: string;
  mode: Mode;
  config: GameConfig;
  phase: Phase;
  currentSeat: number;
  diceValue: number | null;
  legalTokenIds: number[];
  consecutiveSixes: number;
  powerupUsedThisTurn: boolean;
  lastMovedTokenId: number | null;
  extraRollPending: boolean;
  sequence: number;
  turnDeadlineAt: number | null;
  players: PlayerState[];
  barriers: Barrier[];
  winnerSeat: number | null;
  rankings: number[];
  lastEvent: string;
}

export interface GameEvent {
  type: string;
  seat?: number;
  tokenId?: number;
  value?: number;
  message: string;
  [k: string]: unknown;
}

export class GameError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

// ---------------------------------------------------------------- constants

export const START_OFFSET: Record<Colour, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

/** Start squares + star squares. Never capture, never a blockade/barrier. */
export const SAFE_SQUARES: number[] = [0, 8, 13, 21, 26, 34, 39, 47];

/** Landing here (magic mode) grants a random power-up. */
export const MAGIC_SQUARES: number[] = [4, 17, 30, 43];

const SAFE_SET = new Set(SAFE_SQUARES);
const MAGIC_SET = new Set(MAGIC_SQUARES);
const POWERUP_TYPES: PowerupType[] = ['plus_one', 'barrier', 'magic_dice'];
const MAX_POWERUPS_HELD = 2;
const BARRIER_ROUNDS = 2;
const FINISH_PROGRESS = 56;

/**
 * 52 track cells on the 15x15 board, index = global square.
 * [0] is red's start (6,1); the track runs clockwise: east along row 6,
 * north up column 6, south down column 8 past green's start (1,8), east
 * along row 6 to the east arm, south/west past yellow's start (8,13),
 * south down column 8, north up column 6 past blue's start (13,6), west
 * along row 8, and back up column 0 to (6,0) -> (6,1).
 */
export const TRACK_COORDS: { row: number; col: number }[] = [
  { row: 6, col: 1 }, { row: 6, col: 2 }, { row: 6, col: 3 }, { row: 6, col: 4 },
  { row: 6, col: 5 }, { row: 5, col: 6 }, { row: 4, col: 6 }, { row: 3, col: 6 },
  { row: 2, col: 6 }, { row: 1, col: 6 }, { row: 0, col: 6 }, { row: 0, col: 7 },
  { row: 0, col: 8 }, { row: 1, col: 8 }, { row: 2, col: 8 }, { row: 3, col: 8 },
  { row: 4, col: 8 }, { row: 5, col: 8 }, { row: 6, col: 9 }, { row: 6, col: 10 },
  { row: 6, col: 11 }, { row: 6, col: 12 }, { row: 6, col: 13 }, { row: 6, col: 14 },
  { row: 7, col: 14 }, { row: 8, col: 14 }, { row: 8, col: 13 }, { row: 8, col: 12 },
  { row: 8, col: 11 }, { row: 8, col: 10 }, { row: 8, col: 9 }, { row: 9, col: 8 },
  { row: 10, col: 8 }, { row: 11, col: 8 }, { row: 12, col: 8 }, { row: 13, col: 8 },
  { row: 14, col: 8 }, { row: 14, col: 7 }, { row: 14, col: 6 }, { row: 13, col: 6 },
  { row: 12, col: 6 }, { row: 11, col: 6 }, { row: 10, col: 6 }, { row: 9, col: 6 },
  { row: 8, col: 5 }, { row: 8, col: 4 }, { row: 8, col: 3 }, { row: 8, col: 2 },
  { row: 8, col: 1 }, { row: 8, col: 0 }, { row: 7, col: 0 }, { row: 6, col: 0 },
];

// Home columns, progress 51..55 (index 0 = progress 51).
const HOME_COORDS: Record<Colour, { row: number; col: number }[]> = {
  red: [
    { row: 7, col: 1 }, { row: 7, col: 2 }, { row: 7, col: 3 },
    { row: 7, col: 4 }, { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 }, { row: 2, col: 7 }, { row: 3, col: 7 },
    { row: 4, col: 7 }, { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 }, { row: 7, col: 12 }, { row: 7, col: 11 },
    { row: 7, col: 10 }, { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 }, { row: 12, col: 7 }, { row: 11, col: 7 },
    { row: 10, col: 7 }, { row: 9, col: 7 },
  ],
};

// Yard quadrants: red top-left, green top-right, yellow bottom-right,
// blue bottom-left. Slots are spread inside each 6x6 yard.
const YARD_ORIGIN: Record<Colour, { row: number; col: number }> = {
  red: { row: 0, col: 0 },
  green: { row: 0, col: 9 },
  yellow: { row: 9, col: 9 },
  blue: { row: 9, col: 0 },
};
const YARD_SLOTS = [
  { row: 1, col: 1 }, { row: 1, col: 4 },
  { row: 4, col: 1 }, { row: 4, col: 4 },
];

// ------------------------------------------------------------------ helpers

let matchCounter = 0;
let barrierCounter = 0;

function nowOf(opts?: { now?: number }): number {
  return opts?.now ?? Date.now();
}

function setDeadline(state: GameState, now: number): void {
  state.turnDeadlineAt =
    state.phase === 'game_over'
      ? null
      : now + state.config.turnTimerSeconds * 1000;
}

/** Book-keeping shared by every accepted mutating action. */
function commit(state: GameState, events: GameEvent[]): GameEvent[] {
  state.sequence += 1;
  if (events.length > 0) state.lastEvent = events[events.length - 1].message;
  return events;
}

function playerAt(state: GameState, seat: number): PlayerState | undefined {
  return state.players.find((p) => p.seat === seat);
}

function requirePlayer(state: GameState, seat: number): PlayerState {
  const player = playerAt(state, seat);
  if (!player) throw new GameError('invalid_seat', `No player in seat ${seat}.`);
  return player;
}

/** Validate that `seat` may act at all right now; returns the player. */
function requireActor(state: GameState, seat: number): PlayerState {
  if (state.phase === 'game_over') {
    throw new GameError('game_over', 'The game is over.');
  }
  const player = requirePlayer(state, seat);
  if (player.forfeited) {
    throw new GameError('player_forfeited', `${player.name} has forfeited.`);
  }
  if (seat !== state.currentSeat) {
    throw new GameError('not_your_turn', `It is not ${player.name}'s turn.`);
  }
  return player;
}

function requirePhase(state: GameState, phase: Phase, action: string): void {
  if (state.phase !== phase) {
    throw new GameError(
      'wrong_phase',
      `Cannot ${action} while phase is ${state.phase}.`,
    );
  }
}

function rollValue(rng?: () => number, forcedValue?: number): number {
  if (forcedValue !== undefined) {
    if (!Number.isInteger(forcedValue) || forcedValue < 1 || forcedValue > 6) {
      throw new GameError('invalid_dice', `Invalid dice value ${forcedValue}.`);
    }
    return forcedValue;
  }
  const r = (rng ?? Math.random)();
  return Math.min(6, Math.max(1, 1 + Math.floor(r * 6)));
}

function totalProgress(player: PlayerState): number {
  return player.tokens.reduce((sum, t) => sum + Math.max(0, t), 0);
}

function isActive(player: PlayerState): boolean {
  return !player.forfeited && player.finishedRank === null;
}

// --------------------------------------------------------------- board math

export function globalSquare(colour: Colour, progress: number): number | null {
  if (!(colour in START_OFFSET)) {
    throw new GameError('invalid_colour', `Unknown colour ${String(colour)}.`);
  }
  if (progress < 0 || progress > 50) return null;
  return (START_OFFSET[colour] + progress) % 52;
}

export function cellFor(
  colour: Colour,
  progress: number,
  tokenId?: number,
): { row: number; col: number } {
  if (!(colour in START_OFFSET)) {
    throw new GameError('invalid_colour', `Unknown colour ${String(colour)}.`);
  }
  if (progress === -1) {
    const slot = YARD_SLOTS[(((tokenId ?? 0) % 4) + 4) % 4];
    const origin = YARD_ORIGIN[colour];
    return { row: origin.row + slot.row, col: origin.col + slot.col };
  }
  if (progress >= 0 && progress <= 50) {
    const g = globalSquare(colour, progress) as number;
    return { ...TRACK_COORDS[g] };
  }
  if (progress >= 51 && progress <= 55) {
    return { ...HOME_COORDS[colour][progress - 51] };
  }
  if (progress === FINISH_PROGRESS) return { row: 7, col: 7 };
  throw new GameError('invalid_progress', `Invalid token progress ${progress}.`);
}

// -------------------------------------------------------------- create game

export function createGame(opts: {
  matchId?: string;
  mode: Mode;
  playerCount: 2 | 4;
  turnTimerSeconds?: number;
  players: { name: string; isBot?: boolean }[];
  now?: number;
}): GameState {
  if (opts.mode !== 'classic' && opts.mode !== 'magic') {
    throw new GameError('invalid_config', `Unknown mode ${String(opts.mode)}.`);
  }
  if (opts.playerCount !== 2 && opts.playerCount !== 4) {
    throw new GameError('invalid_config', 'playerCount must be 2 or 4.');
  }
  if (!Array.isArray(opts.players) || opts.players.length !== opts.playerCount) {
    throw new GameError(
      'invalid_config',
      `Expected ${opts.playerCount} players, got ${opts.players?.length ?? 0}.`,
    );
  }
  const turnTimerSeconds = opts.turnTimerSeconds ?? 25;
  if (!Number.isFinite(turnTimerSeconds) || turnTimerSeconds < 0) {
    throw new GameError('invalid_config', 'turnTimerSeconds must be >= 0.');
  }
  const now = nowOf(opts);
  // 2P uses opposite colours so both players travel the full board.
  const colours: Colour[] =
    opts.playerCount === 2
      ? ['red', 'yellow']
      : ['red', 'green', 'yellow', 'blue'];

  const players: PlayerState[] = opts.players.map((p, seat) => ({
    seat,
    colour: colours[seat],
    name: p.name?.trim() ? p.name.trim() : `Player ${seat + 1}`,
    isBot: p.isBot ?? false,
    connected: true,
    tokens: [-1, -1, -1, -1],
    powerups: [],
    captures: 0,
    finishedRank: null,
    timeouts: 0,
    forfeited: false,
  }));

  return {
    matchId: opts.matchId ?? `match-${now}-${++matchCounter}`,
    mode: opts.mode,
    config: { mode: opts.mode, playerCount: opts.playerCount, turnTimerSeconds },
    phase: 'waiting_for_roll',
    currentSeat: 0,
    diceValue: null,
    legalTokenIds: [],
    consecutiveSixes: 0,
    powerupUsedThisTurn: false,
    lastMovedTokenId: null,
    extraRollPending: false,
    sequence: 0,
    turnDeadlineAt: now + turnTimerSeconds * 1000,
    players,
    barriers: [],
    winnerSeat: null,
    rankings: [],
    lastEvent: 'Game created.',
  };
}

// ------------------------------------------------------------- legal moves

/** Opponent blockade (2+ of one opponent on a non-safe square) at `g`? */
function hasOpponentBlockade(state: GameState, seat: number, g: number): boolean {
  if (SAFE_SET.has(g)) return false;
  for (const opp of state.players) {
    if (opp.seat === seat || opp.forfeited) continue;
    let count = 0;
    for (const t of opp.tokens) {
      if (globalSquare(opp.colour, t) === g) count += 1;
    }
    if (count >= 2) return true;
  }
  return false;
}

function hasOpponentBarrier(state: GameState, seat: number, g: number): boolean {
  return state.barriers.some((b) => b.globalSquare === g && b.ownerSeat !== seat);
}

/**
 * Can the token at `from` advance to `to` (both progress values, to > from,
 * from >= 0)? Every track square stepped on — passed through or landed on —
 * must be free of opponent blockades and opponent barriers.
 */
function pathClear(
  state: GameState,
  player: PlayerState,
  from: number,
  to: number,
): boolean {
  for (let p = from + 1; p <= to && p <= 50; p += 1) {
    const g = globalSquare(player.colour, p) as number;
    if (hasOpponentBlockade(state, player.seat, g)) return false;
    if (hasOpponentBarrier(state, player.seat, g)) return false;
  }
  return true;
}

export function legalMoves(state: GameState, seat: number, dice: number): number[] {
  const player = playerAt(state, seat);
  if (!player || player.forfeited) return [];
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) return [];
  const moves: number[] = [];
  player.tokens.forEach((progress, tokenId) => {
    if (progress === FINISH_PROGRESS) return;
    if (progress === -1) {
      // Start square is safe: no blockade or barrier can ever sit there.
      if (dice === 6) moves.push(tokenId);
      return;
    }
    const target = progress + dice;
    if (target > FINISH_PROGRESS) return; // exact finish required
    if (!pathClear(state, player, progress, target)) return;
    moves.push(tokenId);
  });
  return moves;
}

export function legalBarrierSquares(state: GameState, seat: number): number[] {
  if (state.mode !== 'magic') return [];
  if (!playerAt(state, seat)) return [];
  const occupied = new Set<number>();
  for (const p of state.players) {
    if (p.forfeited) continue;
    for (const t of p.tokens) {
      const g = globalSquare(p.colour, t);
      if (g !== null) occupied.add(g);
    }
  }
  const barrierSquares = new Set(state.barriers.map((b) => b.globalSquare));
  const squares: number[] = [];
  for (let g = 0; g < 52; g += 1) {
    if (SAFE_SET.has(g) || occupied.has(g) || barrierSquares.has(g)) continue;
    squares.push(g);
  }
  return squares;
}

// ------------------------------------------------------------ turn plumbing

/**
 * Begin `seat`'s turn (turn passed to them from someone else): tick their
 * barriers down (a barrier placed with roundsLeft=2 blocks opponents for
 * two of their turns, then expires as the owner's next turn begins),
 * reset per-turn flags, and set a fresh deadline.
 */
function startTurn(
  state: GameState,
  seat: number,
  now: number,
  events: GameEvent[],
): void {
  state.currentSeat = seat;
  state.phase = 'waiting_for_roll';
  state.diceValue = null;
  state.legalTokenIds = [];
  state.consecutiveSixes = 0;
  state.powerupUsedThisTurn = false;
  state.extraRollPending = false;
  state.lastMovedTokenId = null;

  const surviving: Barrier[] = [];
  for (const barrier of state.barriers) {
    if (barrier.ownerSeat === seat) {
      barrier.roundsLeft -= 1;
      if (barrier.roundsLeft <= 0) {
        events.push({
          type: 'barrier_expired',
          seat,
          globalSquare: barrier.globalSquare,
          message: `The barrier on square ${barrier.globalSquare} expired.`,
        });
        continue;
      }
    }
    surviving.push(barrier);
  }
  state.barriers = surviving;

  setDeadline(state, now);
  const player = requirePlayer(state, seat);
  events.push({
    type: 'turn_changed',
    seat,
    message: `${player.name}'s turn.`,
  });
}

function advanceTurn(state: GameState, now: number, events: GameEvent[]): void {
  const count = state.players.length;
  for (let step = 1; step <= count; step += 1) {
    const seat = (state.currentSeat + step) % count;
    const candidate = state.players[seat];
    if (candidate && isActive(candidate)) {
      startTurn(state, seat, now, events);
      return;
    }
  }
  // Nobody else can play: the current player wins by default.
  finishGame(state, state.currentSeat, events);
}

/** Same player rolls again; per-turn power-up limit and sixes count persist. */
function grantExtraRoll(
  state: GameState,
  seat: number,
  now: number,
  events: GameEvent[],
): void {
  state.phase = 'waiting_for_roll';
  state.diceValue = null;
  state.legalTokenIds = [];
  state.extraRollPending = false;
  setDeadline(state, now);
  const player = requirePlayer(state, seat);
  events.push({
    type: 'extra_roll',
    seat,
    message: `${player.name} gets an extra roll.`,
  });
}

function finishGame(state: GameState, winnerSeat: number, events: GameEvent[]): void {
  const winner = requirePlayer(state, winnerSeat);
  const activeOthers = state.players
    .filter((p) => p.seat !== winnerSeat && !p.forfeited)
    .sort(
      (a, b) =>
        totalProgress(b) - totalProgress(a) ||
        b.captures - a.captures ||
        a.seat - b.seat,
    );
  const forfeitedOthers = state.players
    .filter((p) => p.seat !== winnerSeat && p.forfeited)
    .sort(
      (a, b) =>
        (a.finishedRank ?? Number.MAX_SAFE_INTEGER) -
          (b.finishedRank ?? Number.MAX_SAFE_INTEGER) ||
        a.seat - b.seat,
    );
  const ordered = [winner, ...activeOthers, ...forfeitedOthers];
  state.rankings = ordered.map((p) => p.seat);
  ordered.forEach((p, index) => {
    // A forfeited player's rank was fixed when they forfeited.
    if (!p.forfeited || p.finishedRank === null) p.finishedRank = index + 1;
  });
  state.winnerSeat = winnerSeat;
  state.phase = 'game_over';
  state.diceValue = null;
  state.legalTokenIds = [];
  state.extraRollPending = false;
  state.turnDeadlineAt = null;
  events.push({
    type: 'game_over',
    seat: winnerSeat,
    winnerSeat,
    rankings: [...state.rankings],
    message: `${winner.name} wins the game!`,
  });
}

function hasWon(player: PlayerState): boolean {
  return player.tokens.every((t) => t === FINISH_PROGRESS);
}

/** After a resolved move (and any plus-one decision): extra roll or pass. */
function settleAfterMove(
  state: GameState,
  seat: number,
  extraRoll: boolean,
  now: number,
  events: GameEvent[],
): void {
  if (extraRoll) grantExtraRoll(state, seat, now, events);
  else advanceTurn(state, now, events);
}

// ---------------------------------------------------------- move resolution

interface Resolution {
  from: number;
  to: number;
  captured: { seat: number; tokenId: number }[];
  finishedToken: boolean;
  granted: PowerupType | null;
}

/**
 * Move a token to progress `to` and resolve capture / finish / power-up
 * grant exactly once. Caller has already validated legality.
 */
function resolveAdvance(
  state: GameState,
  player: PlayerState,
  tokenId: number,
  to: number,
  rng: (() => number) | undefined,
  events: GameEvent[],
): Resolution {
  const from = player.tokens[tokenId];
  player.tokens[tokenId] = to;
  state.lastMovedTokenId = tokenId;
  events.push({
    type: 'token_moved',
    seat: player.seat,
    tokenId,
    from,
    to,
    message:
      from === -1
        ? `${player.name} brought a token out of the yard.`
        : `${player.name} moved a token to ${to}.`,
  });

  const captured: { seat: number; tokenId: number }[] = [];
  const g = globalSquare(player.colour, to);
  if (g !== null && !SAFE_SET.has(g)) {
    for (const opp of state.players) {
      if (opp.seat === player.seat || opp.forfeited) continue;
      opp.tokens.forEach((t, oppTokenId) => {
        if (globalSquare(opp.colour, t) === g) {
          opp.tokens[oppTokenId] = -1;
          captured.push({ seat: opp.seat, tokenId: oppTokenId });
          events.push({
            type: 'token_captured',
            seat: player.seat,
            tokenId,
            capturedSeat: opp.seat,
            capturedTokenId: oppTokenId,
            globalSquare: g,
            message: `${player.name} captured ${opp.name}'s token!`,
          });
        }
      });
    }
  }
  player.captures += captured.length;

  const finishedToken = to === FINISH_PROGRESS;
  if (finishedToken) {
    events.push({
      type: 'token_finished',
      seat: player.seat,
      tokenId,
      message: `${player.name} finished a token!`,
    });
  }

  // Magic: landing on a magic tile or capturing grants ONE random power-up.
  let granted: PowerupType | null = null;
  const landedMagic = g !== null && MAGIC_SET.has(g);
  if (
    state.mode === 'magic' &&
    (landedMagic || captured.length > 0) &&
    player.powerups.length < MAX_POWERUPS_HELD
  ) {
    const r = (rng ?? Math.random)();
    const index = Math.min(2, Math.max(0, Math.floor(r * 3)));
    granted = POWERUP_TYPES[index];
    player.powerups.push(granted);
    events.push({
      type: 'powerup_granted',
      seat: player.seat,
      tokenId,
      powerup: granted,
      message: `${player.name} gained a ${granted.replace('_', ' ')} power-up.`,
    });
  }

  return { from, to, captured, finishedToken, granted };
}

// ------------------------------------------------------------------- actions

export function rollDice(
  state: GameState,
  seat: number,
  opts?: { rng?: () => number; now?: number; forcedValue?: number },
): GameEvent[] {
  const player = requireActor(state, seat);
  requirePhase(state, 'waiting_for_roll', 'roll');
  const now = nowOf(opts);
  const value = rollValue(opts?.rng, opts?.forcedValue);
  const events: GameEvent[] = [
    {
      type: 'dice_rolled',
      seat,
      value,
      message: `${player.name} rolled a ${value}.`,
    },
  ];

  if (value === 6) state.consecutiveSixes += 1;
  else state.consecutiveSixes = 0;

  if (state.consecutiveSixes >= 3) {
    // Third six in a row is not played; earlier moves this turn stand.
    events.push({
      type: 'three_sixes',
      seat,
      value,
      message: `${player.name} rolled three sixes in a row and loses the turn.`,
    });
    advanceTurn(state, now, events);
    return commit(state, events);
  }

  state.diceValue = value;
  state.legalTokenIds = legalMoves(state, seat, value);
  if (state.legalTokenIds.length === 0) {
    events.push({
      type: 'no_legal_moves',
      seat,
      value,
      message: `${player.name} has no legal move.`,
    });
    advanceTurn(state, now, events);
    return commit(state, events);
  }

  state.phase = 'waiting_for_move';
  setDeadline(state, now);
  return commit(state, events);
}

export function applyMove(
  state: GameState,
  seat: number,
  tokenId: number,
  opts?: { rng?: () => number; now?: number },
): GameEvent[] {
  const player = requireActor(state, seat);
  requirePhase(state, 'waiting_for_move', 'move');
  const dice = state.diceValue;
  if (dice === null || !legalMoves(state, seat, dice).includes(tokenId)) {
    throw new GameError('illegal_move', `Token ${tokenId} cannot move ${dice}.`);
  }
  const now = nowOf(opts);
  const events: GameEvent[] = [];
  const from = player.tokens[tokenId];
  const to = from === -1 ? 0 : from + dice;
  const res = resolveAdvance(state, player, tokenId, to, opts?.rng, events);

  if (hasWon(player)) {
    finishGame(state, seat, events);
    return commit(state, events);
  }

  // At most one extra roll per move, however many reasons earned it.
  const extraRoll = dice === 6 || res.captured.length > 0 || res.finishedToken;

  // Magic +1 Step offer: pause before the extra-roll / next-turn decision.
  const canPlusOne =
    state.mode === 'magic' &&
    !state.powerupUsedThisTurn &&
    player.powerups.includes('plus_one') &&
    legalMoves(state, seat, 1).includes(tokenId);
  if (canPlusOne) {
    state.phase = 'waiting_for_plus_one';
    state.extraRollPending = extraRoll;
    state.legalTokenIds = [tokenId];
    setDeadline(state, now);
    events.push({
      type: 'plus_one_available',
      seat,
      tokenId,
      message: `${player.name} may use a +1 Step.`,
    });
    return commit(state, events);
  }

  settleAfterMove(state, seat, extraRoll, now, events);
  return commit(state, events);
}

export function usePowerup(
  state: GameState,
  seat: number,
  type: PowerupType,
  opts?: {
    targetGlobalSquare?: number;
    rng?: () => number;
    now?: number;
    forcedValue?: number;
  },
): GameEvent[] {
  const player = requireActor(state, seat);
  if (state.mode !== 'magic') {
    throw new GameError('magic_only', 'Power-ups only exist in Magic mode.');
  }
  if (!POWERUP_TYPES.includes(type)) {
    throw new GameError('invalid_powerup', `Unknown power-up ${String(type)}.`);
  }
  if (state.powerupUsedThisTurn) {
    throw new GameError(
      'powerup_already_used',
      'Only one power-up may be used per turn.',
    );
  }
  if (!player.powerups.includes(type)) {
    throw new GameError(
      'powerup_not_available',
      `${player.name} does not hold a ${type.replace('_', ' ')} power-up.`,
    );
  }
  const now = nowOf(opts);
  const events: GameEvent[] = [];

  if (type === 'barrier') {
    requirePhase(state, 'waiting_for_roll', 'place a barrier');
    const target = opts?.targetGlobalSquare;
    if (target === undefined || !legalBarrierSquares(state, seat).includes(target)) {
      throw new GameError(
        'illegal_barrier_square',
        `A barrier cannot be placed on square ${String(target)}.`,
      );
    }
    consumePowerup(state, player, type);
    const barrier: Barrier = {
      id: `barrier-${++barrierCounter}`,
      ownerSeat: seat,
      globalSquare: target,
      roundsLeft: BARRIER_ROUNDS,
    };
    state.barriers.push(barrier);
    events.push(
      {
        type: 'powerup_used',
        seat,
        powerup: type,
        message: `${player.name} used a barrier power-up.`,
      },
      {
        type: 'barrier_placed',
        seat,
        globalSquare: target,
        barrierId: barrier.id,
        message: `${player.name} placed a barrier on square ${target}.`,
      },
    );
    setDeadline(state, now); // still must roll
    return commit(state, events);
  }

  if (type === 'magic_dice') {
    requirePhase(state, 'waiting_for_move', 'use the magic dice');
    // Validate the reroll value before consuming anything.
    const value = rollValue(opts?.rng, opts?.forcedValue);
    consumePowerup(state, player, type);
    events.push(
      {
        type: 'powerup_used',
        seat,
        powerup: type,
        message: `${player.name} used the magic dice.`,
      },
      {
        type: 'dice_rolled',
        seat,
        value,
        rerolled: true,
        message: `${player.name} rerolled a ${value}.`,
      },
    );
    // A rerolled six still counts toward three sixes; a non-six resets.
    if (value === 6) state.consecutiveSixes += 1;
    else state.consecutiveSixes = 0;

    if (state.consecutiveSixes >= 3) {
      events.push({
        type: 'three_sixes',
        seat,
        value,
        message: `${player.name} rolled three sixes in a row and loses the turn.`,
      });
      advanceTurn(state, now, events);
      return commit(state, events);
    }

    state.diceValue = value;
    state.legalTokenIds = legalMoves(state, seat, value);
    if (state.legalTokenIds.length === 0) {
      events.push({
        type: 'no_legal_moves',
        seat,
        value,
        message: `${player.name} has no legal move.`,
      });
      advanceTurn(state, now, events);
      return commit(state, events);
    }
    state.phase = 'waiting_for_move';
    setDeadline(state, now);
    return commit(state, events);
  }

  // plus_one: advance the just-moved token one more square, re-resolving
  // capture / finish / grant once, then extra-roll-or-next.
  requirePhase(state, 'waiting_for_plus_one', 'use a +1 Step');
  const tokenId = state.lastMovedTokenId;
  if (tokenId === null || !legalMoves(state, seat, 1).includes(tokenId)) {
    throw new GameError('illegal_move', 'The moved token cannot advance one more.');
  }
  consumePowerup(state, player, type);
  events.push({
    type: 'powerup_used',
    seat,
    tokenId,
    powerup: type,
    message: `${player.name} used a +1 Step.`,
  });
  const to = player.tokens[tokenId] + 1;
  const res = resolveAdvance(state, player, tokenId, to, opts?.rng, events);
  const extraRoll =
    state.extraRollPending || res.captured.length > 0 || res.finishedToken;
  state.extraRollPending = false;

  if (hasWon(player)) {
    finishGame(state, seat, events);
    return commit(state, events);
  }
  settleAfterMove(state, seat, extraRoll, now, events);
  return commit(state, events);
}

function consumePowerup(state: GameState, player: PlayerState, type: PowerupType): void {
  player.powerups.splice(player.powerups.indexOf(type), 1);
  state.powerupUsedThisTurn = true;
}

export function skipPlusOne(
  state: GameState,
  seat: number,
  opts?: { now?: number },
): GameEvent[] {
  const player = requireActor(state, seat);
  requirePhase(state, 'waiting_for_plus_one', 'skip the +1 Step');
  const now = nowOf(opts);
  const events: GameEvent[] = [
    {
      type: 'plus_one_skipped',
      seat,
      tokenId: state.lastMovedTokenId ?? undefined,
      message: `${player.name} skipped the +1 Step.`,
    },
  ];
  const extraRoll = state.extraRollPending;
  state.extraRollPending = false;
  // Skipping does not count as using a power-up this turn.
  settleAfterMove(state, seat, extraRoll, now, events);
  return commit(state, events);
}

export function forfeitPlayer(
  state: GameState,
  seat: number,
  opts?: { now?: number },
): GameEvent[] {
  if (state.phase === 'game_over') {
    throw new GameError('game_over', 'The game is over.');
  }
  const player = requirePlayer(state, seat);
  if (player.forfeited) {
    throw new GameError('player_forfeited', `${player.name} has already forfeited.`);
  }
  const now = nowOf(opts);
  const events: GameEvent[] = [
    {
      type: 'player_forfeited',
      seat,
      message: `${player.name} forfeited.`,
    },
  ];

  const priorForfeits = state.players.filter((p) => p.forfeited).length;
  player.forfeited = true;
  player.connected = false;
  // Rank is fixed now: first to forfeit in 4P is 4th, next is 3rd, etc.
  player.finishedRank = state.players.length - priorForfeits;
  // Their tokens and barriers leave the board so they cannot block play.
  player.tokens = [-1, -1, -1, -1];
  player.powerups = [];
  state.barriers = state.barriers.filter((b) => b.ownerSeat !== seat);

  const remaining = state.players.filter(isActive);
  if (remaining.length === 1) {
    finishGame(state, remaining[0].seat, events);
    return commit(state, events);
  }
  if (seat === state.currentSeat) {
    advanceTurn(state, now, events);
  } else if (state.phase === 'waiting_for_move' && state.diceValue !== null) {
    // Removing tokens/barriers may have opened up the current player's move.
    state.legalTokenIds = legalMoves(state, state.currentSeat, state.diceValue);
  }
  return commit(state, events);
}

// ---------------------------------------------------------------------- bot

/** Is a token on global square `g` threatened by an opponent 1..6 behind? */
function inDanger(state: GameState, seat: number, g: number): boolean {
  if (SAFE_SET.has(g)) return false;
  for (const opp of state.players) {
    if (opp.seat === seat || opp.forfeited) continue;
    for (const t of opp.tokens) {
      const og = globalSquare(opp.colour, t);
      if (og === null) continue;
      const distance = (g - og + 52) % 52;
      if (distance >= 1 && distance <= 6) return true;
    }
  }
  return false;
}

export function chooseBotToken(
  state: GameState,
  seat: number,
  rng?: () => number,
): number | null {
  if (state.phase !== 'waiting_for_move' || seat !== state.currentSeat) return null;
  if (state.diceValue === null) return null;
  const player = playerAt(state, seat);
  if (!player || player.forfeited) return null;
  const legal = legalMoves(state, seat, state.diceValue);
  if (legal.length === 0) return null;

  let best: number | null = null;
  let bestScore = -Infinity;
  for (const tokenId of legal) {
    const from = player.tokens[tokenId];
    const to = from === -1 ? 0 : from + state.diceValue;
    const destGlobal = globalSquare(player.colour, to);
    const fromGlobal = globalSquare(player.colour, from);
    let score = to * 0.1; // small progress tie-breaker

    if (to === FINISH_PROGRESS) score += 100;
    if (from === -1) score += 50; // leave the yard
    if (destGlobal !== null && SAFE_SET.has(destGlobal)) score += 40;
    if (destGlobal !== null && MAGIC_SET.has(destGlobal) && state.mode === 'magic') {
      score += 20;
    }
    if (from <= 50 && to >= 51 && to <= 55) score += 35; // enter home column
    else if (to >= 51 && to <= 55) score += 15; // advance inside it

    if (destGlobal !== null && !SAFE_SET.has(destGlobal)) {
      // Capture: worth more when the victim was far advanced.
      for (const opp of state.players) {
        if (opp.seat === seat || opp.forfeited) continue;
        for (const t of opp.tokens) {
          if (globalSquare(opp.colour, t) === destGlobal) {
            score += 80 + Math.max(0, t) * 0.5;
          }
        }
      }
      // Forming a blockade of our own.
      const ownThere = player.tokens.filter(
        (t, i) => i !== tokenId && globalSquare(player.colour, t) === destGlobal,
      ).length;
      if (ownThere >= 1) score += 30;
      // Landing where an opponent can capture next turn.
      if (inDanger(state, seat, destGlobal)) score -= 40;
    }

    // Escaping danger, or breaking up our own blockade / leaving safety.
    if (fromGlobal !== null && inDanger(state, seat, fromGlobal)) {
      const destSafe =
        to >= 51 || (destGlobal !== null && SAFE_SET.has(destGlobal));
      if (destSafe || destGlobal === null || !inDanger(state, seat, destGlobal)) {
        score += 25;
      }
    }
    if (fromGlobal !== null && !SAFE_SET.has(fromGlobal)) {
      const ownThere = player.tokens.filter(
        (t, i) => i !== tokenId && globalSquare(player.colour, t) === fromGlobal,
      ).length;
      if (ownThere >= 1 && to !== FINISH_PROGRESS) score -= 15;
    }
    if (fromGlobal !== null && SAFE_SET.has(fromGlobal) && from !== -1) score -= 10;

    if (rng) score += rng() * 4; // gentle jitter so bots feel less robotic
    if (score > bestScore) {
      bestScore = score;
      best = tokenId;
    }
  }
  return best;
}
