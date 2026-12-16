const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

interface Props {
  value: number | null;
  canRoll: boolean;
  onRoll: () => void;
  rolling?: boolean;
}

export default function Dice({ value, canRoll, onRoll, rolling }: Props) {
  return (
    <div className="dice-wrap">
      <div
        className={`dice${rolling ? ' rolling' : ''}`}
        role="img"
        aria-label={value ? `Dice shows ${value}` : 'Dice not rolled yet'}
      >
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={value && PIPS[value]?.includes(i) ? 'pip on' : 'pip'} />
        ))}
      </div>
      <button type="button" className="btn btn-primary btn-roll" disabled={!canRoll} onClick={onRoll}>
        🎲 Roll
      </button>
    </div>
  );
}
