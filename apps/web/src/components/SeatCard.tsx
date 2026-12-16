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
        <span className="seat-avatar seat-avatar-empty" aria-hidden="true">○</span>
        <div className="seat-info">
          <strong>Open seat</strong>
          <span className="muted">Share the invite link</span>
        </div>
        <span className="ready-badge">Waiting</span>
        {children}
      </div>
    );
  }
  return (
    <div
      className={`seat-card colour-${seat.colour}${isCurrentTurn ? ' current-turn' : ''}${isYou ? ' is-you' : ''}`}
      data-colour={seat.colour}
    >
      <span className="seat-avatar" aria-hidden="true">{seat.isBot ? '🤖' : seat.avatar}</span>
      <div className="seat-info">
        <strong className="seat-name">
          {seat.name}
          {isYou && <span className="seat-tag tag-you">You</span>}
          {isHost && <span className="seat-tag tag-host"><span aria-hidden="true">♛</span> Host</span>}
          {seat.isBot && <span className="seat-tag">Bot</span>}
        </strong>
        <span className="muted seat-meta">
          <span className={`colour-dot colour-bg-${seat.colour}`} aria-hidden="true" /> {COLOUR_LABEL[seat.colour]}
          {!seat.connected && !seat.isBot ? ' · reconnecting…' : ''}
        </span>
        {detail && <span className="muted seat-detail">{detail}</span>}
      </div>
      <span className={seat.ready ? 'ready-badge on' : 'ready-badge'}
        aria-label={seat.ready ? 'Ready' : 'Not ready'}>
        {seat.ready ? '✓ Ready' : 'Not ready'}
      </span>
      {children}
    </div>
  );
}
