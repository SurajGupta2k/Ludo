import { useMemo } from 'react';
import {
  MAGIC_SQUARES, SAFE_SQUARES, START_OFFSET, TRACK_COORDS, cellFor,
  type Colour, type GameState,
} from '@ludo/engine';

export interface BoardProps {
  game: GameState;
  mySeat: number;
  onTokenClick: (tokenId: number) => void;
  /** Global squares that can receive a barrier; when set, those cells are buttons. */
  barrierTargets?: number[] | null;
  onCellClick?: (globalSquare: number) => void;
}

const COLOURS: Colour[] = ['red', 'green', 'yellow', 'blue'];

/** Home-column cells per colour (progress 51..55), per CONTRACTS geometry. */
const HOME_CELLS: Record<Colour, { row: number; col: number }[]> = {
  red: [1, 2, 3, 4, 5].map((col) => ({ row: 7, col })),
  green: [1, 2, 3, 4, 5].map((row) => ({ row, col: 7 })),
  yellow: [13, 12, 11, 10, 9].map((col) => ({ row: 7, col })),
  blue: [13, 12, 11, 10, 9].map((row) => ({ row, col: 7 })),
};

/** Yard corner (top-left row/col of each 6x6 yard). */
const YARD_ORIGIN: Record<Colour, { row: number; col: number }> = {
  red: { row: 0, col: 0 }, green: { row: 0, col: 9 },
  yellow: { row: 9, col: 9 }, blue: { row: 9, col: 0 },
};

const key = (row: number, col: number) => `${row},${col}`;

export default function Board({ game, mySeat, onTokenClick, barrierTargets, onCellClick }: BoardProps) {
  const trackIndex = useMemo(() => {
    const m = new Map<string, number>();
    TRACK_COORDS.forEach((c, i) => m.set(key(c.row, c.col), i));
    return m;
  }, []);
  const homeColour = useMemo(() => {
    const m = new Map<string, Colour>();
    COLOURS.forEach((colour) => HOME_CELLS[colour].forEach((c) => m.set(key(c.row, c.col), colour)));
    return m;
  }, []);
  const startColour = useMemo(() => {
    const m = new Map<number, Colour>();
    COLOURS.forEach((c) => m.set(START_OFFSET[c], c));
    return m;
  }, []);

  const activeColours = new Set(game.players.map((p) => p.colour));
  const myTurnMove =
    game.currentSeat === mySeat && game.phase === 'waiting_for_move' && !barrierTargets;
  const legal = new Set(myTurnMove ? game.legalTokenIds : []);
  const barrierSet = new Set(barrierTargets ?? []);
  const barrierBySquare = new Map(game.barriers.map((b) => [b.globalSquare, b]));

  // Group tokens by cell so stacked tokens shrink/offset.
  interface Placed { seat: number; colour: Colour; tokenId: number; row: number; col: number; progress: number }
  const placed: Placed[] = [];
  for (const p of game.players) {
    p.tokens.forEach((progress, tokenId) => {
      const cell = cellFor(p.colour, progress, tokenId);
      placed.push({ seat: p.seat, colour: p.colour, tokenId, row: cell.row, col: cell.col, progress });
    });
  }
  const cellCounts = new Map<string, number>();
  const cellSeen = new Map<string, number>();
  placed.forEach((t) => cellCounts.set(key(t.row, t.col), (cellCounts.get(key(t.row, t.col)) ?? 0) + 1));

  const cells = [];
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 15; col++) {
      const k = key(row, col);
      const track = trackIndex.get(k);
      const home = homeColour.get(k);
      const inCentre = row >= 6 && row <= 8 && col >= 6 && col <= 8;
      if (inCentre) continue; // rendered as one triangle block below

      let cls = 'board-cell';
      let content: React.ReactNode = null;
      if (track !== undefined) {
        cls += ' track';
        const sc = startColour.get(track);
        if (sc) cls += ` colour-bg-${sc} start-cell`;
        if (SAFE_SQUARES.includes(track) && !sc) content = <span className="cell-mark">★</span>;
        if (game.mode === 'magic' && MAGIC_SQUARES.includes(track)) {
          cls += ' magic-cell';
          content = <span className="cell-mark magic-mark">✦</span>;
        }
        const barrier = barrierBySquare.get(track);
        if (barrier) {
          cls += ' has-barrier';
          content = <span className="cell-mark barrier-mark" title={`Barrier (${barrier.roundsLeft} rounds left)`}>◆</span>;
        }
      } else if (home) {
        cls += ` home-cell colour-bg-${home}`;
      } else {
        // Yard area: find owning corner.
        const yard = COLOURS.find((c) => {
          const o = YARD_ORIGIN[c];
          return row >= o.row && row < o.row + 6 && col >= o.col && col < o.col + 6;
        });
        if (yard) {
          cls += ` yard yard-${yard} colour-bg-${yard}${activeColours.has(yard) ? '' : ' yard-inactive'}`;
          const o = YARD_ORIGIN[yard];
          const inner = row > o.row && row < o.row + 5 && col > o.col && col < o.col + 5;
          if (inner) cls += ' yard-inner';
        } else {
          cls += ' blank';
        }
      }

      const isBarrierTarget = track !== undefined && barrierSet.has(track);
      cells.push(
        isBarrierTarget ? (
          <button
            key={k} type="button"
            className={`${cls} barrier-target`}
            style={{ gridRow: row + 1, gridColumn: col + 1 }}
            aria-label={`Place barrier on square ${track}`}
            onClick={() => onCellClick?.(track)}
          >
            <span className="cell-mark barrier-mark" aria-hidden="true">◆</span>
          </button>
        ) : (
          <div key={k} className={cls} style={{ gridRow: row + 1, gridColumn: col + 1 }} aria-hidden="true">
            {content}
          </div>
        ),
      );
    }
  }

  return (
    <div className="board-wrap">
    <div className="board" role="group" aria-label="Ludo board">
      <div className="board-grid">
        {cells}
        <div className="board-centre" style={{ gridRow: '7 / 10', gridColumn: '7 / 10' }} aria-hidden="true">
          <span className="centre-star">★</span>
        </div>
      </div>
      {placed.map((t) => {
        const k = key(t.row, t.col);
        const idx = cellSeen.get(k) ?? 0;
        cellSeen.set(k, idx + 1);
        const count = cellCounts.get(k) ?? 1;
        const offsets = count === 1 ? [[0, 0]] :
          count === 2 ? [[-18, 0], [18, 0]] :
          count === 3 ? [[-18, -14], [18, -14], [0, 16]] :
          [[-18, -16], [18, -16], [-18, 16], [18, 16]];
        const [dx, dy] = offsets[Math.min(idx, offsets.length - 1)];
        const isLegal = t.seat === mySeat && legal.has(t.tokenId);
        const size = count > 1 ? 58 : 82;
        const style: React.CSSProperties = {
          left: `${((t.col + 0.5) / 15) * 100}%`,
          top: `${((t.row + 0.5) / 15) * 100}%`,
          width: `${size / 15}%`,
          height: `${size / 15}%`,
          transform: `translate(calc(-50% + ${dx}%), calc(-50% + ${dy}%))`,
          zIndex: isLegal ? 5 : 3,
        };
        const label = `${t.colour} token ${t.tokenId + 1}${t.progress === -1 ? ' in yard' : t.progress === 56 ? ' finished' : ''}`;
        return isLegal ? (
          <button
            key={`${t.seat}-${t.tokenId}`} type="button"
            className={`token colour-bg-${t.colour} legal`}
            style={style} aria-label={`Move ${label}`}
            onClick={() => onTokenClick(t.tokenId)}
          >
            <span className="token-inner" />
          </button>
        ) : (
          <div
            key={`${t.seat}-${t.tokenId}`}
            className={`token colour-bg-${t.colour}`}
            style={style} role="img" aria-label={label}
          >
            <span className="token-inner" />
          </div>
        );
      })}
    </div>
    <p className="board-legend" aria-hidden="true">
      <span><span className="legend-mark safe">★</span> Safe</span>
      {game.mode === 'magic' && <span><span className="legend-mark magic">✦</span> Magic</span>}
      {game.mode === 'magic' && <span><span className="legend-mark barrier">◆</span> Barrier</span>}
      <span><span className="legend-mark home">♛</span> Home column</span>
    </p>
    </div>
  );
}
