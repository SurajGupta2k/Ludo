import { useEffect, useRef, useState } from 'react';

const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

interface Props {
  value: number | null;
  canRoll: boolean;
  onRoll: () => void;
  rolling?: boolean;
  /** Name of the player whose turn it is; captured alongside each roll. */
  rollerLabel?: string;
  /** Change this to forget the remembered last roll (new game / rematch). */
  resetKey?: string | number;
  /**
   * Last roll reported via action ack/engine events. Needed because an
   * auto-pass snapshot arrives with diceValue already cleared, so the
   * rolled value may never appear in `value` at all.
   */
  lastRollOverride?: { value: number; roller?: string; seq: number } | null;
}

interface LastRoll { value: number; roller?: string }

export default function Dice({ value, canRoll, onRoll, rolling, rollerLabel, resetKey, lastRollOverride }: Props) {
  // The engine clears diceValue when a turn auto-passes (no legal move,
  // three sixes, timeout), which made the rolled number vanish instantly.
  // Remember the last non-null value client-side and keep showing it,
  // ghosted and labelled, until the next roll. No protocol change.
  const [lastRoll, setLastRoll] = useState<LastRoll | null>(null);
  const [justRolled, setJustRolled] = useState(false);
  const prevValue = useRef<number | null>(null);

  useEffect(() => { setLastRoll(null); prevValue.current = null; }, [resetKey]);

  useEffect(() => {
    if (lastRollOverride) {
      setLastRoll({ value: lastRollOverride.value, roller: lastRollOverride.roller });
      setJustRolled(true);
      const id = setTimeout(() => setJustRolled(false), 600);
      return () => clearTimeout(id);
    }
  }, [lastRollOverride]);

  useEffect(() => {
    if (value !== null && value !== prevValue.current) {
      setLastRoll({ value, roller: rollerLabel });
      setJustRolled(true);
      const id = setTimeout(() => setJustRolled(false), 600);
      prevValue.current = value;
      return () => clearTimeout(id);
    }
    if (value === null) prevValue.current = null;
  }, [value, rollerLabel]);

  const shown = value ?? lastRoll?.value ?? null;
  const isLastRoll = value === null && lastRoll !== null;

  return (
    <div className="dice-wrap">
      <div className="dice-stack">
        <div
          key={shown ?? 'blank'}
          className={`dice${rolling || justRolled ? ' rolling' : ''}${isLastRoll ? ' last-roll' : ''}${shown === null ? ' blank' : ''}`}
          role="img"
          aria-label={
            value ? `Dice shows ${value}` :
            isLastRoll ? `Last roll was ${lastRoll.value}${lastRoll.roller ? ` by ${lastRoll.roller}` : ''}` :
            'Dice not rolled yet'
          }
        >
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className={shown && PIPS[shown]?.includes(i) ? 'pip on' : 'pip'} />
          ))}
          {shown === null && <span className="dice-crown" aria-hidden="true">♛</span>}
        </div>
        <span className={`dice-caption${isLastRoll ? ' on' : ''}`} aria-hidden={!isLastRoll}>
          {isLastRoll
            ? `Last roll ${lastRoll.value}${lastRoll.roller ? ` · ${lastRoll.roller}` : ''}`
            : ' '}
        </span>
      </div>
      <button type="button" className="btn btn-primary btn-roll" disabled={!canRoll} onClick={onRoll}>
        Roll dice
      </button>
    </div>
  );
}
