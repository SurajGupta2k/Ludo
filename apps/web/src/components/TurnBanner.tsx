import { useEffect, useState } from 'react';
import type { GameState } from '@ludo/engine';

interface Props {
  game: GameState;
  mySeat: number;
  /** Display names by seat (falls back to engine player names). */
  names?: Record<number, string>;
}

export default function TurnBanner({ game, mySeat, names }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!game.turnDeadlineAt || game.phase === 'game_over') return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [game.turnDeadlineAt, game.phase]);

  const current = game.players.find((p) => p.seat === game.currentSeat);
  const currentName = names?.[game.currentSeat] ?? current?.name ?? 'Player';
  const mine = game.currentSeat === mySeat;

  let text: string;
  if (game.phase === 'game_over') {
    const winner = game.players.find((p) => p.seat === game.winnerSeat);
    text = `${names?.[game.winnerSeat ?? -1] ?? winner?.name ?? 'Someone'} takes the crown`;
  } else if (mine) {
    text =
      game.phase === 'waiting_for_roll' ? 'Your turn — roll the dice' :
      game.phase === 'waiting_for_move' ? `Your turn — move a token ${game.diceValue ?? ''} step${game.diceValue === 1 ? '' : 's'}` :
      'Use +1 Step, or skip?';
  } else {
    text = `${currentName} is playing…`;
  }

  const totalMs = game.config.turnTimerSeconds * 1000;
  const leftMs = game.turnDeadlineAt ? Math.max(0, game.turnDeadlineAt - now) : null;
  const pct = leftMs !== null && totalMs > 0 ? Math.min(100, (leftMs / totalMs) * 100) : null;

  return (
    <div className={`turn-banner${mine && game.phase !== 'game_over' ? ' my-turn' : ''}`}
      data-colour={current?.colour} aria-live="polite">
      <strong className="turn-text">
        {current && game.phase !== 'game_over' && (
          <span className={`colour-dot colour-bg-${current.colour}`} aria-hidden="true" />
        )}
        {text}
        {pct !== null && game.phase !== 'game_over' && (
          <span className={`turn-seconds${pct < 25 ? ' low' : ''}`}>{Math.ceil((leftMs ?? 0) / 1000)}s</span>
        )}
      </strong>
      {game.lastEvent && <span className="muted last-event">{game.lastEvent}</span>}
      {pct !== null && game.phase !== 'game_over' && (
        <div className="timer-track" role="progressbar" aria-label="Turn time left"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className={`timer-fill${pct < 25 ? ' low' : ''}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}
