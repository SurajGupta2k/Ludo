/// <reference types="node" />
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GameError,
  MAGIC_SQUARES,
  SAFE_SQUARES,
  START_OFFSET,
  TRACK_COORDS,
  applyMove,
  cellFor,
  chooseBotToken,
  createGame,
  forfeitPlayer,
  globalSquare,
  legalBarrierSquares,
  legalMoves,
  rollDice,
  skipPlusOne,
  usePowerup,
  type GameState,
  type Mode,
} from '@ludo/engine';

const NOW = 1_700_000_000_000;

function game(mode: Mode = 'classic', playerCount: 2 | 4 = 2): GameState {
  return createGame({
    matchId: 'test-match',
    mode,
    playerCount,
    turnTimerSeconds: 25,
    players: Array.from({ length: playerCount }, (_, i) => ({
      name: `P${i}`,
      isBot: i > 0,
    })),
    now: NOW,
  });
}

/** Put `seat` to move with a known dice value, bypassing the roll. */
function setupMove(state: GameState, seat: number, dice: number): void {
  state.currentSeat = seat;
  state.phase = 'waiting_for_move';
  state.diceValue = dice;
  state.legalTokenIds = legalMoves(state, seat, dice);
  state.consecutiveSixes = dice === 6 ? 1 : 0;
}

/** Progress value that puts `colour` on global square `g` (track only). */
function progressOn(colour: keyof typeof START_OFFSET, g: number): number {
  return (g - START_OFFSET[colour] + 52) % 52;
}

function assertGameError(fn: () => unknown, code: string): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof GameError, `expected GameError, got ${String(err)}`);
    assert.equal((err as GameError).code, code);
    return true;
  });
}

// ------------------------------------------------------------------ creation

describe('createGame', () => {
  test('2P uses opposite colours red/yellow, 4P uses all four in order', () => {
    assert.deepEqual(game('classic', 2).players.map((p) => p.colour), ['red', 'yellow']);
    assert.deepEqual(game('classic', 4).players.map((p) => p.colour), [
      'red', 'green', 'yellow', 'blue',
    ]);
  });

  test('initial state: waiting for seat 0 to roll, deadline set, tokens in yard', () => {
    const s = game('magic', 4);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.currentSeat, 0);
    assert.equal(s.diceValue, null);
    assert.equal(s.sequence, 0);
    assert.equal(s.turnDeadlineAt, NOW + 25_000);
    assert.equal(s.config.turnTimerSeconds, 25);
    for (const p of s.players) {
      assert.deepEqual(p.tokens, [-1, -1, -1, -1]);
      assert.deepEqual(p.powerups, []);
      assert.equal(p.captures, 0);
      assert.equal(p.finishedRank, null);
      assert.equal(p.forfeited, false);
    }
  });

  test('rejects mismatched player list and bad config', () => {
    assertGameError(
      () => createGame({ mode: 'classic', playerCount: 4, players: [{ name: 'a' }] }),
      'invalid_config',
    );
    assertGameError(
      () =>
        createGame({
          mode: 'classic',
          playerCount: 2,
          turnTimerSeconds: -1,
          players: [{ name: 'a' }, { name: 'b' }],
        }),
      'invalid_config',
    );
  });
});

// ------------------------------------------------------------------ geometry

describe('board geometry', () => {
  test('TRACK_COORDS: 52 unique cells, [0]=(6,1), starts at offsets', () => {
    assert.equal(TRACK_COORDS.length, 52);
    assert.equal(new Set(TRACK_COORDS.map((c) => `${c.row},${c.col}`)).size, 52);
    assert.deepEqual(TRACK_COORDS[0], { row: 6, col: 1 });
    for (const c of TRACK_COORDS) {
      assert.ok(c.row >= 0 && c.row <= 14 && c.col >= 0 && c.col <= 14);
    }
    // Each colour's start square is its offset, and consecutive track
    // squares are neighbours (the four arm corners step diagonally).
    for (const colour of ['red', 'green', 'yellow', 'blue'] as const) {
      assert.deepEqual(cellFor(colour, 0), TRACK_COORDS[START_OFFSET[colour]]);
    }
    for (let i = 0; i < 52; i += 1) {
      const a = TRACK_COORDS[i];
      const b = TRACK_COORDS[(i + 1) % 52];
      const dist = Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
      assert.ok(dist >= 1 && dist <= 2, `step ${i} distance ${dist}`);
    }
  });

  test('safe and magic squares match the contract', () => {
    assert.deepEqual(SAFE_SQUARES, [0, 8, 13, 21, 26, 34, 39, 47]);
    assert.deepEqual(MAGIC_SQUARES, [4, 17, 30, 43]);
    assert.deepEqual(START_OFFSET, { red: 0, green: 13, yellow: 26, blue: 39 });
  });

  test('globalSquare wraps and is null off-track', () => {
    assert.equal(globalSquare('red', 0), 0);
    assert.equal(globalSquare('red', 50), 50);
    assert.equal(globalSquare('green', 0), 13);
    assert.equal(globalSquare('yellow', 30), 4); // (26+30)%52
    assert.equal(globalSquare('blue', 50), 37); // (39+50)%52
    assert.equal(globalSquare('red', -1), null);
    assert.equal(globalSquare('red', 51), null);
    assert.equal(globalSquare('red', 56), null);
  });

  test('cellFor: home columns run toward the centre', () => {
    assert.deepEqual(cellFor('red', 51), { row: 7, col: 1 });
    assert.deepEqual(cellFor('red', 55), { row: 7, col: 5 });
    assert.deepEqual(cellFor('green', 51), { row: 1, col: 7 });
    assert.deepEqual(cellFor('green', 55), { row: 5, col: 7 });
    assert.deepEqual(cellFor('yellow', 51), { row: 7, col: 13 });
    assert.deepEqual(cellFor('yellow', 55), { row: 7, col: 9 });
    assert.deepEqual(cellFor('blue', 51), { row: 13, col: 7 });
    assert.deepEqual(cellFor('blue', 55), { row: 9, col: 7 });
    // Last track square (progress 50) sits next to the home-column entry.
    for (const colour of ['red', 'green', 'yellow', 'blue'] as const) {
      const last = cellFor(colour, 50);
      const home = cellFor(colour, 51);
      assert.equal(Math.abs(last.row - home.row) + Math.abs(last.col - home.col), 1);
    }
  });

  test('cellFor: distinct yard slots in the right quadrant, centre at 56', () => {
    const quadrants = {
      red: (r: number, c: number) => r < 6 && c < 6,
      green: (r: number, c: number) => r < 6 && c > 8,
      yellow: (r: number, c: number) => r > 8 && c > 8,
      blue: (r: number, c: number) => r > 8 && c < 6,
    } as const;
    for (const colour of ['red', 'green', 'yellow', 'blue'] as const) {
      const slots = [0, 1, 2, 3].map((id) => cellFor(colour, -1, id));
      assert.equal(new Set(slots.map((c) => `${c.row},${c.col}`)).size, 4);
      for (const slot of slots) assert.ok(quadrants[colour](slot.row, slot.col));
      assert.deepEqual(cellFor(colour, 56), { row: 7, col: 7 });
    }
  });
});

// -------------------------------------------------------------- classic rules

describe('yard exit and no legal move', () => {
  test('need a 6 to leave the yard', () => {
    const s = game();
    assert.deepEqual(legalMoves(s, 0, 5), []);
    assert.deepEqual(legalMoves(s, 0, 6), [0, 1, 2, 3]);
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    assert.equal(s.phase, 'waiting_for_move');
    applyMove(s, 0, 2, { now: NOW });
    assert.equal(s.players[0].tokens[2], 0);
  });

  test('rolling without a legal move passes the turn', () => {
    const s = game();
    const events = rollDice(s, 0, { forcedValue: 3, now: NOW + 1000 });
    assert.ok(events.some((e) => e.type === 'no_legal_moves'));
    assert.equal(s.currentSeat, 1);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.diceValue, null);
    assert.equal(s.turnDeadlineAt, NOW + 1000 + 25_000);
  });

  test('rng maps [0,1) to dice 1..6', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    rollDice(s, 0, { rng: () => 0, now: NOW });
    assert.equal(s.diceValue, 1);
    const s2 = game();
    rollDice(s2, 0, { rng: () => 0.999, now: NOW });
    assert.equal(s2.diceValue, 6);
  });
});

describe('extra rolls', () => {
  test('rolling a 6 earns an extra roll', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.currentSeat, 0);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.diceValue, null);
    assert.equal(s.consecutiveSixes, 1);
  });

  test('capture earns an extra roll; a plain move passes the turn', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s, 0, 2);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.currentSeat, 0);
    assert.equal(s.phase, 'waiting_for_roll');

    rollDice(s, 0, { forcedValue: 3, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.currentSeat, 1);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.consecutiveSixes, 0);
  });

  test('finishing a token earns an extra roll', () => {
    const s = game();
    s.players[0].tokens = [54, 10, -1, -1];
    setupMove(s, 0, 2);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[0].tokens[0], 56);
    assert.equal(s.currentSeat, 0);
    assert.equal(s.phase, 'waiting_for_roll');
  });

  test('six + capture in one move still earns only one extra roll', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 16), -1, -1, -1];
    setupMove(s, 0, 6);
    applyMove(s, 0, 0, { now: NOW }); // lands 16, captures, rolled 6
    assert.equal(s.currentSeat, 0);
    rollDice(s, 0, { forcedValue: 2, now: NOW });
    applyMove(s, 0, 0, { now: NOW }); // plain move: turn must pass now
    assert.equal(s.currentSeat, 1);
  });
});

describe('three consecutive sixes', () => {
  test('third six is not played and the turn passes', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[0].tokens[0], 22);
    assert.equal(s.consecutiveSixes, 2);
    const events = rollDice(s, 0, { forcedValue: 6, now: NOW });
    assert.ok(events.some((e) => e.type === 'three_sixes'));
    assert.equal(s.players[0].tokens[0], 22); // third six not played
    assert.equal(s.currentSeat, 1);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.consecutiveSixes, 0);
  });

  test('a non-six between sixes resets the count', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[1].tokens = [10, -1, -1, -1];
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    rollDice(s, 0, { forcedValue: 4, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.currentSeat, 1);
    rollDice(s, 1, { forcedValue: 6, now: NOW });
    applyMove(s, 1, 0, { now: NOW });
    assert.equal(s.consecutiveSixes, 1);
    assert.equal(s.currentSeat, 1);
  });
});

describe('capture and safe squares', () => {
  test('landing on a single opponent captures it back to the yard', () => {
    const s = game();
    s.players[0].tokens = [9, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s, 0, 3);
    const events = applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[1].tokens[0], -1);
    assert.equal(s.players[0].captures, 1);
    assert.ok(events.some((e) => e.type === 'token_captured'));
  });

  test('captures single tokens of two different opponents on one square', () => {
    const s = game('classic', 4);
    s.players[0].tokens = [8, -1, -1, -1];
    s.players[1].tokens = [progressOn('green', 10), -1, -1, -1];
    s.players[2].tokens = [progressOn('yellow', 10), -1, -1, -1];
    setupMove(s, 0, 2);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[1].tokens[0], -1);
    assert.equal(s.players[2].tokens[0], -1);
    assert.equal(s.players[0].captures, 2);
  });

  test('passing over an opponent does not capture', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s, 0, 4);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[1].tokens[0], progressOn('yellow', 12));
    assert.equal(s.players[0].captures, 0);
  });

  test('safe squares never capture, even with several opponents there', () => {
    const s = game('classic', 4);
    s.players[0].tokens = [6, -1, -1, -1];
    // Two green tokens on safe square 8: no blockade, no capture.
    s.players[1].tokens = [progressOn('green', 8), progressOn('green', 8), -1, -1];
    assert.ok(legalMoves(s, 0, 2).includes(0));
    assert.ok(legalMoves(s, 0, 3).includes(0)); // can also pass through
    setupMove(s, 0, 2);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[0].tokens[0], 8);
    assert.equal(s.players[1].tokens[0], progressOn('green', 8));
    assert.equal(s.players[0].captures, 0);
  });

  test('leaving the yard onto an occupied start square captures nobody', () => {
    const s = game();
    s.players[1].tokens = [progressOn('yellow', 0), -1, -1, -1]; // on red start
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[0].tokens[0], 0);
    assert.equal(s.players[1].tokens[0], progressOn('yellow', 0));
  });
});

describe('blockade wall', () => {
  function blockadeGame(): GameState {
    const s = game();
    s.players[0].tokens = [10, 20, -1, -1];
    // Two yellow tokens on global 12 (non-safe): a wall for red.
    s.players[1].tokens = [progressOn('yellow', 12), progressOn('yellow', 12), -1, -1];
    return s;
  }

  test('opponent blockade cannot be landed on or passed', () => {
    const s = blockadeGame();
    assert.ok(!legalMoves(s, 0, 2).includes(0)); // would land on 12
    assert.ok(!legalMoves(s, 0, 3).includes(0)); // would pass through 12
    assert.ok(legalMoves(s, 0, 1).includes(0)); // stops short: fine
    assert.ok(legalMoves(s, 0, 2).includes(1)); // other token unaffected
  });

  test('own blockade does not block own tokens', () => {
    const s = game();
    s.players[0].tokens = [10, 12, 12, -1];
    assert.ok(legalMoves(s, 0, 2).includes(0));
    assert.ok(legalMoves(s, 0, 3).includes(0));
  });

  test('a single opponent token is not a wall', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    assert.ok(legalMoves(s, 0, 3).includes(0));
  });
});

describe('home column and exact finish', () => {
  test('token enters its private home column at progress 51', () => {
    const s = game();
    s.players[0].tokens = [50, -1, -1, -1];
    setupMove(s, 0, 3);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.players[0].tokens[0], 53);
    assert.deepEqual(cellFor('red', 53), { row: 7, col: 3 });
    assert.equal(globalSquare('red', 53), null);
  });

  test('overshooting the finish is illegal; exact roll finishes', () => {
    const s = game();
    s.players[0].tokens = [55, 54, -1, -1];
    assert.ok(!legalMoves(s, 0, 2).includes(0)); // 55+2 overshoots
    assert.ok(legalMoves(s, 0, 2).includes(1)); // 54+2 = 56 exact
    assert.ok(legalMoves(s, 0, 1).includes(0));
    setupMove(s, 0, 2);
    assertGameError(() => applyMove(s, 0, 0, { now: NOW }), 'illegal_move');
    applyMove(s, 0, 1, { now: NOW });
    assert.equal(s.players[0].tokens[1], 56);
  });

  test('finished tokens cannot move again', () => {
    const s = game();
    s.players[0].tokens = [56, 10, -1, -1];
    assert.deepEqual(legalMoves(s, 0, 6), [1, 2, 3]);
  });
});

describe('win and rankings', () => {
  test('first to finish all four wins; others ranked by total progress', () => {
    const s = game('classic', 4);
    s.players[0].tokens = [56, 56, 56, 55];
    s.players[1].tokens = [40, 40, -1, -1]; // total 80
    s.players[2].tokens = [50, 50, 50, 50]; // total 200
    s.players[3].tokens = [10, -1, -1, -1]; // total 10
    setupMove(s, 0, 1);
    const events = applyMove(s, 0, 3, { now: NOW });
    assert.equal(s.phase, 'game_over');
    assert.equal(s.winnerSeat, 0);
    assert.deepEqual(s.rankings, [0, 2, 1, 3]);
    assert.equal(s.players[0].finishedRank, 1);
    assert.equal(s.players[2].finishedRank, 2);
    assert.equal(s.turnDeadlineAt, null);
    assert.ok(events.some((e) => e.type === 'game_over'));
    assertGameError(() => rollDice(s, 0, { forcedValue: 1 }), 'game_over');
  });
});

describe('invalid actions', () => {
  test('wrong turn / wrong phase / illegal token throw and do not mutate', () => {
    const s = game();
    const seq = s.sequence;
    assertGameError(() => rollDice(s, 1, { forcedValue: 6 }), 'not_your_turn');
    assertGameError(() => applyMove(s, 0, 0), 'wrong_phase');
    assert.equal(s.sequence, seq);

    rollDice(s, 0, { forcedValue: 6, now: NOW });
    assertGameError(() => rollDice(s, 0, { forcedValue: 6 }), 'wrong_phase');
    assertGameError(() => applyMove(s, 1, 0), 'not_your_turn');
    assert.equal(s.players[0].tokens[0], -1);
  });

  test('sequence increments once per accepted action, lastEvent updates', () => {
    const s = game();
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    assert.equal(s.sequence, 1);
    assert.match(s.lastEvent, /rolled a 6/);
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.sequence, 2);
    assert.ok(s.lastEvent.length > 0);
  });

  test('deadline refreshes whenever a player must act', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    rollDice(s, 0, { forcedValue: 2, now: NOW + 5000 });
    assert.equal(s.turnDeadlineAt, NOW + 5000 + 25_000); // must move
    applyMove(s, 0, 0, { now: NOW + 9000 });
    assert.equal(s.currentSeat, 1);
    assert.equal(s.turnDeadlineAt, NOW + 9000 + 25_000); // next must roll
  });
});

// --------------------------------------------------------------------- magic

describe('magic power-up grants', () => {
  test('landing on a magic tile grants a random power-up via rng', () => {
    const s = game('magic');
    s.players[0].tokens = [3, -1, -1, -1]; // global 3 -> 4 is magic
    setupMove(s, 0, 1);
    const events = applyMove(s, 0, 0, { rng: () => 0, now: NOW });
    assert.deepEqual(s.players[0].powerups, ['plus_one']);
    assert.ok(events.some((e) => e.type === 'powerup_granted'));
  });

  test('capturing grants a power-up; rng picks the type', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s, 0, 2);
    applyMove(s, 0, 0, { rng: () => 0.5, now: NOW }); // floor(1.5)=1 -> barrier
    assert.deepEqual(s.players[0].powerups, ['barrier']);

    const s2 = game('magic');
    s2.players[0].tokens = [10, -1, -1, -1];
    s2.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s2, 0, 2);
    applyMove(s2, 0, 0, { rng: () => 0.99, now: NOW }); // -> magic_dice
    assert.deepEqual(s2.players[0].powerups, ['magic_dice']);
  });

  test('magic tile + capture in one move grants only one power-up', () => {
    const s = game('magic');
    s.players[0].tokens = [3, -1, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 4), -1, -1, -1];
    setupMove(s, 0, 1);
    applyMove(s, 0, 0, { rng: () => 0.5, now: NOW });
    assert.equal(s.players[0].powerups.length, 1);
    assert.equal(s.players[1].tokens[0], -1);
  });

  test('inventory cap of 2 blocks further grants', () => {
    const s = game('magic');
    s.players[0].tokens = [3, -1, -1, -1];
    s.players[0].powerups = ['barrier', 'magic_dice'];
    setupMove(s, 0, 1);
    applyMove(s, 0, 0, { rng: () => 0, now: NOW });
    assert.deepEqual(s.players[0].powerups, ['barrier', 'magic_dice']);
  });

  test('classic mode never grants and rejects power-up use', () => {
    const s = game('classic');
    s.players[0].tokens = [3, -1, -1, -1];
    setupMove(s, 0, 1);
    applyMove(s, 0, 0, { rng: () => 0, now: NOW });
    assert.deepEqual(s.players[0].powerups, []);
    assert.deepEqual(legalBarrierSquares(s, 0), []);
    const s2 = game('classic');
    s2.players[0].powerups = ['barrier'];
    assertGameError(
      () => usePowerup(s2, 0, 'barrier', { targetGlobalSquare: 10 }),
      'magic_only',
    );
  });
});

describe('magic dice', () => {
  test('rerolls once in waiting_for_move and recomputes legal moves', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[0].powerups = ['magic_dice'];
    rollDice(s, 0, { forcedValue: 2, now: NOW });
    assert.deepEqual(s.legalTokenIds, [0]);
    usePowerup(s, 0, 'magic_dice', { forcedValue: 6, now: NOW });
    assert.equal(s.diceValue, 6);
    assert.deepEqual(s.legalTokenIds, [0, 1, 2, 3]);
    assert.deepEqual(s.players[0].powerups, []);
    assert.equal(s.powerupUsedThisTurn, true);
    assert.equal(s.phase, 'waiting_for_move');
  });

  test('only usable in waiting_for_move, and only if held', () => {
    const s = game('magic');
    s.players[0].powerups = ['magic_dice'];
    assertGameError(
      () => usePowerup(s, 0, 'magic_dice', { forcedValue: 3 }),
      'wrong_phase',
    );
    const s2 = game('magic');
    s2.players[0].tokens = [10, -1, -1, -1];
    rollDice(s2, 0, { forcedValue: 2, now: NOW });
    assertGameError(
      () => usePowerup(s2, 0, 'magic_dice', { forcedValue: 3 }),
      'powerup_not_available',
    );
  });

  test('rerolled six counts toward three sixes; non-six resets the count', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[0].powerups = ['magic_dice'];
    rollDice(s, 0, { forcedValue: 6, now: NOW }); // sixes = 1
    usePowerup(s, 0, 'magic_dice', { forcedValue: 6, now: NOW }); // sixes = 2
    assert.equal(s.consecutiveSixes, 2);
    applyMove(s, 0, 0, { now: NOW }); // extra roll
    assert.equal(s.currentSeat, 0);
    const events = rollDice(s, 0, { forcedValue: 6, now: NOW }); // third six
    assert.ok(events.some((e) => e.type === 'three_sixes'));
    assert.equal(s.currentSeat, 1);

    const s2 = game('magic');
    s2.players[0].tokens = [10, -1, -1, -1];
    s2.players[0].powerups = ['magic_dice'];
    rollDice(s2, 0, { forcedValue: 6, now: NOW });
    usePowerup(s2, 0, 'magic_dice', { forcedValue: 3, now: NOW });
    assert.equal(s2.consecutiveSixes, 0);
    applyMove(s2, 0, 0, { now: NOW }); // no extra roll: reroll was not a six
    assert.equal(s2.currentSeat, 1);
  });

  test('reroll into a third six forfeits the roll immediately', () => {
    const s = game('magic');
    s.players[0].tokens = [16, -1, -1, -1];
    s.players[0].powerups = ['magic_dice'];
    s.consecutiveSixes = 1;
    rollDice(s, 0, { forcedValue: 6, now: NOW }); // sixes = 2
    const events = usePowerup(s, 0, 'magic_dice', { forcedValue: 6, now: NOW });
    assert.ok(events.some((e) => e.type === 'three_sixes'));
    assert.equal(s.currentSeat, 1);
    assert.equal(s.players[0].tokens[0], 16); // reroll not played
    assert.deepEqual(s.players[0].powerups, []); // but power-up was spent
  });

  test('reroll with no legal move passes the turn', () => {
    const s = game('magic');
    s.players[0].tokens = [55, 56, 56, 56];
    s.players[0].powerups = ['magic_dice'];
    rollDice(s, 0, { forcedValue: 1, now: NOW });
    const events = usePowerup(s, 0, 'magic_dice', { forcedValue: 4, now: NOW });
    assert.ok(events.some((e) => e.type === 'no_legal_moves'));
    assert.equal(s.currentSeat, 1);
  });
});

describe('plus_one', () => {
  function plusOneGame(): GameState {
    const s = game('magic');
    s.players[0].tokens = [9, -1, -1, -1];
    s.players[0].powerups = ['plus_one'];
    s.players[1].tokens = [progressOn('yellow', 11), -1, -1, -1];
    return s;
  }

  test('offered after a move; using it advances and re-resolves capture', () => {
    const s = plusOneGame();
    setupMove(s, 0, 1); // 9 -> 10, no capture yet
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.phase, 'waiting_for_plus_one');
    assert.equal(s.extraRollPending, false);
    assert.equal(s.turnDeadlineAt, NOW + 25_000);
    usePowerup(s, 0, 'plus_one', { rng: () => 0.5, now: NOW }); // 10 -> 11 captures
    assert.equal(s.players[0].tokens[0], 11);
    assert.equal(s.players[1].tokens[0], -1);
    assert.equal(s.players[0].captures, 1);
    // Capture on the +1 earns the extra roll; capture also grants a power-up.
    assert.equal(s.currentSeat, 0);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.deepEqual(s.players[0].powerups, ['barrier']);
  });

  test('skip proceeds to the next player when no extra roll was earned', () => {
    const s = plusOneGame();
    setupMove(s, 0, 1);
    applyMove(s, 0, 0, { now: NOW });
    skipPlusOne(s, 0, { now: NOW });
    assert.equal(s.currentSeat, 1);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.deepEqual(s.players[0].powerups, ['plus_one']); // not consumed
    assert.equal(s.powerupUsedThisTurn, false);
  });

  test('extraRollPending: skip still grants the earned extra roll', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[0].powerups = ['plus_one'];
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW }); // six => extra roll pending
    assert.equal(s.phase, 'waiting_for_plus_one');
    assert.equal(s.extraRollPending, true);
    skipPlusOne(s, 0, { now: NOW });
    assert.equal(s.currentSeat, 0);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.extraRollPending, false);
  });

  test('using plus_one keeps an already-earned extra roll', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[0].powerups = ['plus_one'];
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW }); // 10 -> 16
    usePowerup(s, 0, 'plus_one', { now: NOW }); // 16 -> 17 (magic tile: grant)
    assert.equal(s.players[0].tokens[0], 17);
    assert.equal(s.currentSeat, 0);
    assert.equal(s.phase, 'waiting_for_roll');
  });

  test('plus_one can finish a token and win the game', () => {
    const s = game('magic');
    s.players[0].tokens = [56, 56, 56, 54];
    s.players[0].powerups = ['plus_one'];
    setupMove(s, 0, 1); // 54 -> 55
    applyMove(s, 0, 3, { now: NOW });
    assert.equal(s.phase, 'waiting_for_plus_one');
    usePowerup(s, 0, 'plus_one', { now: NOW }); // 55 -> 56, all finished
    assert.equal(s.phase, 'game_over');
    assert.equal(s.winnerSeat, 0);
    assert.equal(s.turnDeadlineAt, null);
  });

  test('not offered when token cannot advance (finished / blocked)', () => {
    const s = game('magic');
    s.players[0].tokens = [54, 10, -1, -1];
    s.players[0].powerups = ['plus_one'];
    setupMove(s, 0, 2); // 54 -> 56 finished, cannot advance further
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.phase, 'waiting_for_roll'); // finish extra roll, no offer
    assert.equal(s.currentSeat, 0);

    const s2 = game('magic');
    s2.players[0].tokens = [9, -1, -1, -1];
    s2.players[0].powerups = ['plus_one'];
    // Yellow blockade on global 11 blocks the +1 step from 10.
    s2.players[1].tokens = [progressOn('yellow', 11), progressOn('yellow', 11), -1, -1];
    setupMove(s2, 0, 1);
    applyMove(s2, 0, 0, { now: NOW });
    assert.equal(s2.currentSeat, 1); // no offer, turn passed
  });

  test('plus_one / skip only valid in waiting_for_plus_one', () => {
    const s = game('magic');
    s.players[0].powerups = ['plus_one'];
    assertGameError(() => usePowerup(s, 0, 'plus_one'), 'wrong_phase');
    assertGameError(() => skipPlusOne(s, 0), 'wrong_phase');
  });
});

describe('barrier', () => {
  test('placed in waiting_for_roll with roundsLeft=2, stays in roll phase', () => {
    const s = game('magic');
    s.players[0].powerups = ['barrier'];
    const events = usePowerup(s, 0, 'barrier', { targetGlobalSquare: 10, now: NOW });
    assert.equal(s.barriers.length, 1);
    assert.equal(s.barriers[0].ownerSeat, 0);
    assert.equal(s.barriers[0].globalSquare, 10);
    assert.equal(s.barriers[0].roundsLeft, 2);
    assert.equal(s.phase, 'waiting_for_roll');
    assert.deepEqual(s.players[0].powerups, []);
    assert.ok(events.some((e) => e.type === 'barrier_placed'));
  });

  test('opponents cannot land on or pass a barrier; the owner can', () => {
    const s = game('magic');
    s.barriers = [{ id: 'b1', ownerSeat: 0, globalSquare: 12, roundsLeft: 2 }];
    s.players[1].tokens = [progressOn('yellow', 10), -1, -1, -1];
    assert.ok(!legalMoves(s, 1, 2).includes(0)); // land on 12
    assert.ok(!legalMoves(s, 1, 3).includes(0)); // pass through 12
    assert.ok(legalMoves(s, 1, 1).includes(0)); // stop short
    s.players[0].tokens = [10, -1, -1, -1];
    assert.ok(legalMoves(s, 0, 2).includes(0)); // owner lands on it
    assert.ok(legalMoves(s, 0, 3).includes(0)); // owner passes it
  });

  test('illegal barrier targets: safe, occupied, existing barrier, wrong phase', () => {
    const s = game('magic');
    s.players[0].powerups = ['barrier'];
    s.players[0].tokens = [10, -1, -1, -1]; // occupies global 10
    s.barriers = [{ id: 'b1', ownerSeat: 1, globalSquare: 20, roundsLeft: 1 }];
    const legal = legalBarrierSquares(s, 0);
    assert.ok(!legal.includes(8)); // safe
    assert.ok(!legal.includes(0)); // start (safe)
    assert.ok(!legal.includes(10)); // occupied
    assert.ok(!legal.includes(20)); // existing barrier
    assert.ok(legal.includes(11));
    for (const target of [8, 10, 20, 99]) {
      assertGameError(
        () => usePowerup(s, 0, 'barrier', { targetGlobalSquare: target }),
        'illegal_barrier_square',
      );
    }
    assert.deepEqual(s.players[0].powerups, ['barrier']); // nothing consumed

    rollDice(s, 0, { forcedValue: 2, now: NOW });
    assertGameError(
      () => usePowerup(s, 0, 'barrier', { targetGlobalSquare: 11 }),
      'wrong_phase',
    );
  });

  test('expires after 2 rounds: ticks when owner turn comes around', () => {
    const s = game('magic');
    s.players[0].powerups = ['barrier'];
    usePowerup(s, 0, 'barrier', { targetGlobalSquare: 10, now: NOW });
    // All tokens in yard: non-six rolls auto-pass the turn.
    const pass = (seat: number) => rollDice(s, seat, { forcedValue: 3, now: NOW });
    pass(0); // -> seat 1
    assert.equal(s.barriers[0].roundsLeft, 2);
    pass(1); // -> seat 0 again: tick to 1
    assert.equal(s.currentSeat, 0);
    assert.equal(s.barriers.length, 1);
    assert.equal(s.barriers[0].roundsLeft, 1);
    pass(0); // -> seat 1 (barrier still blocks this round)
    assert.equal(s.barriers.length, 1);
    const events = pass(1); // -> seat 0: tick to 0, removed
    assert.equal(s.currentSeat, 0);
    assert.equal(s.barriers.length, 0);
    assert.ok(events.some((e) => e.type === 'barrier_expired'));
  });

  test('extra rolls do not tick the owner barrier', () => {
    const s = game('magic');
    s.players[0].tokens = [20, -1, -1, -1];
    s.players[0].powerups = ['barrier'];
    usePowerup(s, 0, 'barrier', { targetGlobalSquare: 10, now: NOW });
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    applyMove(s, 0, 0, { now: NOW }); // extra roll, same turn
    assert.equal(s.barriers[0].roundsLeft, 2);
  });
});

describe('one power-up per turn', () => {
  test('barrier then magic dice in the same turn is rejected', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[0].powerups = ['barrier', 'magic_dice'];
    usePowerup(s, 0, 'barrier', { targetGlobalSquare: 20, now: NOW });
    rollDice(s, 0, { forcedValue: 2, now: NOW });
    assertGameError(
      () => usePowerup(s, 0, 'magic_dice', { forcedValue: 5 }),
      'powerup_already_used',
    );
    // Limit persists across an extra roll within the same turn.
    const s2 = game('magic');
    s2.players[0].tokens = [10, -1, -1, -1];
    s2.players[0].powerups = ['barrier', 'magic_dice'];
    usePowerup(s2, 0, 'barrier', { targetGlobalSquare: 20, now: NOW });
    rollDice(s2, 0, { forcedValue: 6, now: NOW });
    applyMove(s2, 0, 0, { now: NOW }); // extra roll, still same turn
    assert.equal(s2.powerupUsedThisTurn, true);
    rollDice(s2, 0, { forcedValue: 2, now: NOW });
    assertGameError(
      () => usePowerup(s2, 0, 'magic_dice', { forcedValue: 5 }),
      'powerup_already_used',
    );
  });

  test('magic dice used => plus_one is not offered after the move', () => {
    const s = game('magic');
    s.players[0].tokens = [10, -1, -1, -1];
    s.players[0].powerups = ['magic_dice', 'plus_one'];
    rollDice(s, 0, { forcedValue: 2, now: NOW });
    usePowerup(s, 0, 'magic_dice', { forcedValue: 3, now: NOW });
    applyMove(s, 0, 0, { now: NOW });
    assert.equal(s.currentSeat, 1); // no plus-one pause
    assert.equal(s.phase, 'waiting_for_roll');
  });

  test('limit resets when the turn comes back around', () => {
    const s = game('magic');
    s.players[0].powerups = ['barrier', 'barrier'];
    usePowerup(s, 0, 'barrier', { targetGlobalSquare: 10, now: NOW });
    rollDice(s, 0, { forcedValue: 3, now: NOW }); // no move, pass
    rollDice(s, 1, { forcedValue: 3, now: NOW }); // pass back
    assert.equal(s.currentSeat, 0);
    assert.equal(s.powerupUsedThisTurn, false);
    usePowerup(s, 0, 'barrier', { targetGlobalSquare: 11, now: NOW });
    assert.equal(s.barriers.length, 2);
  });
});

// ----------------------------------------------------------------------- bot

describe('chooseBotToken', () => {
  test('returns null when not waiting for a move', () => {
    const s = game();
    assert.equal(chooseBotToken(s, 0), null);
    rollDice(s, 0, { forcedValue: 6, now: NOW });
    assert.equal(chooseBotToken(s, 1), null); // not their turn
    assert.ok([0, 1, 2, 3].includes(chooseBotToken(s, 0) as number));
  });

  test('prefers capturing and finishing over plain moves', () => {
    const s = game();
    s.players[0].tokens = [10, 20, -1, -1];
    s.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s, 0, 2);
    assert.equal(chooseBotToken(s, 0), 0); // captures

    const s2 = game();
    s2.players[0].tokens = [54, 10, -1, -1];
    s2.players[1].tokens = [progressOn('yellow', 12), -1, -1, -1];
    setupMove(s2, 0, 2);
    assert.equal(chooseBotToken(s2, 0), 0); // finishes (beats capture by token1)
  });

  test('prefers leaving the yard on a six when nothing better exists', () => {
    const s = game();
    s.players[0].tokens = [10, -1, -1, -1];
    setupMove(s, 0, 6);
    const choice = chooseBotToken(s, 0);
    assert.ok(choice !== null && choice >= 1);
  });

  test('only ever returns legal tokens (blockade respected)', () => {
    const s = game('magic', 4);
    s.players[0].tokens = [10, 20, 30, -1];
    s.players[2].tokens = [progressOn('yellow', 12), progressOn('yellow', 12), -1, -1];
    s.barriers = [{ id: 'b', ownerSeat: 1, globalSquare: 32, roundsLeft: 2 }];
    setupMove(s, 0, 2); // token0 blocked by wall, token2 blocked by barrier
    assert.deepEqual(s.legalTokenIds, [1]);
    assert.equal(chooseBotToken(s, 0, () => 0.5), 1);
  });
});

// ------------------------------------------------------------------- forfeit

describe('forfeitPlayer', () => {
  test('2P forfeit ends the game with the other player as winner', () => {
    const s = game();
    s.players[0].tokens = [30, -1, -1, -1];
    const events = forfeitPlayer(s, 0, { now: NOW });
    assert.equal(s.phase, 'game_over');
    assert.equal(s.winnerSeat, 1);
    assert.deepEqual(s.rankings, [1, 0]);
    assert.equal(s.players[0].forfeited, true);
    assert.equal(s.players[0].finishedRank, 2);
    assert.deepEqual(s.players[0].tokens, [-1, -1, -1, -1]);
    assert.equal(s.turnDeadlineAt, null);
    assert.ok(events.some((e) => e.type === 'player_forfeited'));
    assertGameError(() => forfeitPlayer(s, 1), 'game_over');
  });

  test('4P forfeit: game continues, current-player forfeit passes turn', () => {
    const s = game('magic', 4);
    s.players[0].powerups = ['barrier'];
    usePowerup(s, 0, 'barrier', { targetGlobalSquare: 10, now: NOW });
    forfeitPlayer(s, 0, { now: NOW + 1000 });
    assert.equal(s.phase, 'waiting_for_roll');
    assert.equal(s.currentSeat, 1);
    assert.equal(s.barriers.length, 0); // forfeited player's barriers removed
    assert.equal(s.players[0].finishedRank, 4);
    assert.equal(s.turnDeadlineAt, NOW + 1000 + 25_000);

    // Non-current forfeit keeps the current player's turn and deadline.
    const deadline = s.turnDeadlineAt;
    forfeitPlayer(s, 3, { now: NOW + 5000 });
    assert.equal(s.currentSeat, 1);
    assert.equal(s.turnDeadlineAt, deadline);
    assert.equal(s.players[3].finishedRank, 3);

    // One more forfeit leaves a single active player: they win.
    forfeitPlayer(s, 2, { now: NOW });
    assert.equal(s.phase, 'game_over');
    assert.equal(s.winnerSeat, 1);
    assert.deepEqual(s.rankings, [1, 2, 3, 0]);
  });

  test('turn rotation skips forfeited players', () => {
    const s = game('classic', 4);
    forfeitPlayer(s, 1, { now: NOW });
    rollDice(s, 0, { forcedValue: 3, now: NOW }); // no move -> next active
    assert.equal(s.currentSeat, 2);
  });
});
