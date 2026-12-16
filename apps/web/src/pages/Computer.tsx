import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyMove, chooseBotToken, createGame, legalBarrierSquares, rollDice,
  skipPlusOne, usePowerup,
  type GameState, type Mode, type PowerupType,
} from '@ludo/engine';
import Board from '../components/Board';
import Dice from '../components/Dice';
import PowerupTray from '../components/PowerupTray';
import TurnBanner from '../components/TurnBanner';
import { loadGuest } from '../lib/guest';

type Difficulty = 'easy' | 'medium' | 'hard';
const BOT_NAMES = ['Robo', 'Pixel', 'Turbo'];
const HUMAN_SEAT = 0;

export default function Computer() {
  const [mode, setMode] = useState<Mode>('magic');
  const [playerCount, setPlayerCount] = useState<2 | 4>(4);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [game, setGame] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [barrierArmed, setBarrierArmed] = useState(false);

  const start = useCallback(() => {
    const guest = loadGuest();
    const players = [{ name: guest.name.trim() || 'You', isBot: false }];
    for (let i = 1; i < playerCount; i++) players.push({ name: `${BOT_NAMES[i - 1]} 🤖`, isBot: true });
    setError(null);
    setBarrierArmed(false);
    setGame(createGame({ mode, playerCount, turnTimerSeconds: 3600, players }));
  }, [mode, playerCount]);

  /** Run a mutating engine action on a clone, then publish it. */
  const act = useCallback((fn: (g: GameState) => void) => {
    setGame((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      try {
        fn(next);
        setError(null);
        return next;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'That move is not allowed.');
        return prev;
      }
    });
  }, []);

  // Bot turns: one engine step every ~750ms so moves are watchable.
  useEffect(() => {
    if (!game || game.phase === 'game_over' || game.currentSeat === HUMAN_SEAT) return;
    const seat = game.currentSeat;
    const id = setTimeout(() => {
      act((g) => {
        if (g.currentSeat !== seat || g.phase === 'game_over') return;
        const bot = g.players.find((p) => p.seat === seat);
        if (g.phase === 'waiting_for_roll') {
          const targets = g.mode === 'magic' && bot?.powerups.includes('barrier') && !g.powerupUsedThisTurn
            ? legalBarrierSquares(g, seat) : [];
          if (targets.length > 0 && Math.random() < 0.35) {
            usePowerup(g, seat, 'barrier', {
              targetGlobalSquare: targets[Math.floor(Math.random() * targets.length)],
            });
          } else {
            rollDice(g, seat);
          }
        } else if (g.phase === 'waiting_for_move') {
          if (g.mode === 'magic' && bot?.powerups.includes('magic_dice') && !g.powerupUsedThisTurn
              && (g.diceValue ?? 6) <= 2 && Math.random() < 0.6) {
            usePowerup(g, seat, 'magic_dice');
            return;
          }
          const randomChance = difficulty === 'easy' ? 0.6 : difficulty === 'medium' ? 0.2 : 0;
          let token = chooseBotToken(g, seat);
          if (token !== null && g.legalTokenIds.length > 1 && Math.random() < randomChance) {
            token = g.legalTokenIds[Math.floor(Math.random() * g.legalTokenIds.length)];
          }
          if (token !== null) applyMove(g, seat, token);
        } else if (g.phase === 'waiting_for_plus_one') {
          if (bot?.powerups.includes('plus_one') && !g.powerupUsedThisTurn) {
            usePowerup(g, seat, 'plus_one');
          } else {
            skipPlusOne(g, seat);
          }
        }
      });
    }, 750);
    return () => clearTimeout(id);
  }, [game, act, difficulty]);

  useEffect(() => {
    if (!game || game.currentSeat !== HUMAN_SEAT || game.phase !== 'waiting_for_roll') setBarrierArmed(false);
  }, [game]);

  const barrierTargets = useMemo(() => {
    if (!barrierArmed || !game) return null;
    try { return legalBarrierSquares(game, HUMAN_SEAT); } catch { return []; }
  }, [barrierArmed, game]);

  if (!game) {
    return (
      <main className="page narrow">
        <h1>Play vs Computer 🤖</h1>
        <p className="muted">Instant game against bots — same rules, no room needed.</p>
        <div className="card form-card">
          <fieldset className="option-group">
            <legend className="label">Mode</legend>
            <div className="option-row">
              {([['classic', '🎲 Classic'], ['magic', '✨ Magic']] as [Mode, string][]).map(([v, label]) => (
                <button key={v} type="button" aria-pressed={mode === v}
                  className={`btn btn-option${mode === v ? ' selected' : ''}`}
                  onClick={() => setMode(v)}>{label}</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="option-group">
            <legend className="label">Players</legend>
            <div className="option-row">
              {([2, 4] as const).map((v) => (
                <button key={v} type="button" aria-pressed={playerCount === v}
                  className={`btn btn-option${playerCount === v ? ' selected' : ''}`}
                  onClick={() => setPlayerCount(v)}>{v} players</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="option-group">
            <legend className="label">Difficulty</legend>
            <div className="option-row">
              {([['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] as [Difficulty, string][]).map(([v, label]) => (
                <button key={v} type="button" aria-pressed={difficulty === v}
                  className={`btn btn-option${difficulty === v ? ' selected' : ''}`}
                  onClick={() => setDifficulty(v)}>{label}</button>
              ))}
            </div>
          </fieldset>
          <button type="button" className="btn btn-primary btn-big" onClick={start}>▶ Start game</button>
        </div>
      </main>
    );
  }

  const displayGame: GameState = { ...game, turnDeadlineAt: null };
  const names: Record<number, string> = {};
  game.players.forEach((p) => { names[p.seat] = p.name; });
  const onPowerup = (type: PowerupType) => {
    if (type === 'barrier') { setBarrierArmed((v) => !v); return; }
    act((g) => { usePowerup(g, HUMAN_SEAT, type); });
  };

  return (
    <main className="page room-page">
      {error && <p className="error" role="alert">{error}</p>}
      <section className="game-layout">
        <div className="game-main">
          <TurnBanner game={displayGame} mySeat={HUMAN_SEAT} names={names} />
          <Board
            game={game} mySeat={HUMAN_SEAT} barrierTargets={barrierTargets}
            onTokenClick={(tokenId) => act((g) => { applyMove(g, HUMAN_SEAT, tokenId); })}
            onCellClick={(globalSquare) => {
              setBarrierArmed(false);
              act((g) => { usePowerup(g, HUMAN_SEAT, 'barrier', { targetGlobalSquare: globalSquare }); });
            }}
          />
          <div className="game-controls">
            <Dice
              value={game.diceValue}
              canRoll={game.currentSeat === HUMAN_SEAT && game.phase === 'waiting_for_roll'}
              onRoll={() => { setBarrierArmed(false); act((g) => { rollDice(g, HUMAN_SEAT); }); }}
            />
            <PowerupTray game={game} mySeat={HUMAN_SEAT} barrierArmed={barrierArmed}
              onUse={onPowerup}
              onSkipPlusOne={() => act((g) => { skipPlusOne(g, HUMAN_SEAT); })} />
          </div>
          {game.phase === 'game_over' && (
            <div className="card result-card">
              <h2>🏆 {names[game.winnerSeat ?? -1] ?? 'Winner'} wins!</h2>
              <ol className="rankings">
                {game.rankings.map((seat) => (
                  <li key={seat}><strong>{names[seat]}</strong>
                    <span className="muted"> — ⚔️ {game.players.find((p) => p.seat === seat)?.captures ?? 0} captures</span>
                  </li>
                ))}
              </ol>
              <div className="share-row">
                <button type="button" className="btn btn-primary btn-big" onClick={start}>🔁 Play again</button>
                <button type="button" className="btn btn-secondary" onClick={() => setGame(null)}>Change setup</button>
              </div>
            </div>
          )}
        </div>
        <aside className="game-side">
          <div className="seat-grid">
            {game.players.map((p) => (
              <div key={p.seat} className={`seat-card colour-${p.colour}${game.currentSeat === p.seat && game.phase !== 'game_over' ? ' current-turn' : ''}`}>
                <span className="seat-avatar">{p.isBot ? '🤖' : loadGuest().avatar}</span>
                <div className="seat-info">
                  <strong>{p.name}{p.seat === HUMAN_SEAT ? ' (you)' : ''}</strong>
                  <span className="muted">🏠 {p.tokens.filter((t) => t === 56).length}/4 home · ⚔️ {p.captures} captures</span>
                </div>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => setGame(null)}>Quit to setup</button>
        </aside>
      </section>
    </main>
  );
}
