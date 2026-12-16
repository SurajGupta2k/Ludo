import type { SeatInfo } from '../lib/types';
import { COLOUR_LABEL } from '../lib/types';

interface Props {
  seat: SeatInfo | null;
  seatIndex: number;
  isHost?: boolean;
  isYou?: boolean;
  isCurrentTurn?: boolean;
  /** Extra line, e.g. captures / finished rank during a game. */
  detail?: string;
  children?: React.ReactNode;
}

export default function SeatCard({ seat, seatIndex, isHost, isYou, isCurrentTurn, detail, children }: Props) {
  if (!seat) {
    return (
      <div className="seat-card empty" aria-label={`Seat ${seatIndex + 1} waiting`}>
        <span className="seat-avatar">⏳</span>
        <div className="seat-info">
          <strong>Waiting…</strong>
          <span className="muted">Share the invite link</span>
        </div>
        {children}
      </div>
    );
  }
  return (
    <div className={`seat-card colour-${seat.colour}${isCurrentTurn ? ' current-turn' : ''}`}>
      <span className="seat-avatar" aria-hidden="true">{seat.isBot ? '🤖' : seat.avatar}</span>
      <div className="seat-info">
        <strong>
          {seat.name}{isYou ? ' (you)' : ''}
        </strong>
        <span className="muted">
          <span className={`colour-dot colour-bg-${seat.colour}`} /> {COLOUR_LABEL[seat.colour]}
          {isHost ? ' · 👑 Host' : ''}
          {seat.isBot ? ' · Bot' : ''}
          {!seat.connected && !seat.isBot ? ' · 🔌 reconnecting…' : ''}
        </span>
        {detail && <span className="muted">{detail}</span>}
      </div>
      <span className={seat.ready ? 'ready-badge on' : 'ready-badge'} aria-label={seat.ready ? 'Ready' : 'Not ready'}>
        {seat.ready ? '✓ Ready' : '…'}
      </span>
      {children}
    </div>
  );
}
