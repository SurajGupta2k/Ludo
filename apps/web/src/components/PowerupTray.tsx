import type { GameState, PowerupType } from '@ludo/engine';

export const POWERUP_META: Record<PowerupType, { label: string; icon: string; hint: string }> = {
  plus_one: { label: '+1 Step', icon: '👟', hint: 'Move the same token one extra square' },
  barrier: { label: 'Barrier', icon: '🧱', hint: 'Block a square for 2 rounds — tap a highlighted square' },
  magic_dice: { label: 'Magic Dice', icon: '✨', hint: 'Reroll the dice once before moving' },
};

interface Props {
  game: GameState;
  mySeat: number;
  barrierArmed: boolean;
  onUse: (type: PowerupType) => void;
  onSkipPlusOne: () => void;
}

export default function PowerupTray({ game, mySeat, barrierArmed, onUse, onSkipPlusOne }: Props) {
  if (game.mode !== 'magic') return null;
  const me = game.players.find((p) => p.seat === mySeat);
  const inventory = me?.powerups ?? [];
  const myTurn = game.currentSeat === mySeat && game.phase !== 'game_over';

  const enabledFor = (type: PowerupType): boolean => {
    if (!myTurn || game.powerupUsedThisTurn) return false;
    if (type === 'magic_dice') return game.phase === 'waiting_for_move';
    if (type === 'barrier') return game.phase === 'waiting_for_roll';
    if (type === 'plus_one') return game.phase === 'waiting_for_plus_one';
    return false;
  };

  return (
    <div className="powerup-tray" aria-label="Your power-ups">
      <span className="powerup-title">Power-ups</span>
      {inventory.length === 0 && <span className="muted">None yet — land on ✨ or capture to earn one.</span>}
      {inventory.map((type, i) => (
        <button
          key={`${type}-${i}`}
          type="button"
          className={`btn btn-powerup${type === 'barrier' && barrierArmed ? ' armed' : ''}`}
          disabled={!enabledFor(type)}
          title={POWERUP_META[type].hint}
          onClick={() => onUse(type)}
        >
          {POWERUP_META[type].icon} {POWERUP_META[type].label}
        </button>
      ))}
      {myTurn && game.phase === 'waiting_for_plus_one' && (
        <button type="button" className="btn btn-secondary" onClick={onSkipPlusOne}>
          Skip +1
        </button>
      )}
      {barrierArmed && <span className="muted">Tap a highlighted square to place the barrier.</span>}
    </div>
  );
}
