import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { legalBarrierSquares, type PowerupType } from '@ludo/engine';
import Board from '../components/Board';
import ChatPanel from '../components/ChatPanel';
import Dice from '../components/Dice';
import PowerupTray from '../components/PowerupTray';
import SeatCard from '../components/SeatCard';
import TurnBanner from '../components/TurnBanner';
import { clearRoomCred, loadGuest, loadRoomCred, saveRoomCred } from '../lib/guest';
import { emitAck, getSocket } from '../lib/socket';
import type { ChatMessage, JoinAck, Snapshot } from '../lib/types';
import '../game.css';

export default function Room() {
  const { code: rawCode = '' } = useParams();
  const code = rawCode.toUpperCase();
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [barrierArmed, setBarrierArmed] = useState(false);
  const [lastRoll, setLastRoll] = useState<{ value: number; roller?: string; seq: number } | null>(null);
  const joinedRef = useRef(false);

  useEffect(() => {
    const socket = getSocket();
    const onState = (payload: { snapshot: Snapshot }) => {
      if (payload?.snapshot?.room?.code === code) setSnapshot(payload.snapshot);
    };
    const onChat = (m: ChatMessage) => setMessages((prev) => [...prev.slice(-99), m]);
    const onError = (e: { code: string; message: string }) => setError(e.message);
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('room_state', onState);
    socket.on('chat_message', onChat);
    socket.on('error_message', onError);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setConnected(socket.connected);
    socket.connect();

    if (!joinedRef.current) {
      joinedRef.current = true;
      const guest = loadGuest();
      const cred = loadRoomCred(code);
      void emitAck<JoinAck>('join_room', {
        code,
        name: guest.name.trim() || 'Guest',
        avatar: guest.avatar,
        ...(cred ? { guestToken: cred.guestToken } : {}),
      }).then((ack) => {
        if (!ack.ok) { setFatal(ack.error.message); return; }
        saveRoomCred(ack.code, { guestToken: ack.guestToken, seat: ack.seat });
        setSnapshot(ack.snapshot);
      });
    }
    return () => {
      socket.off('room_state', onState);
      socket.off('chat_message', onChat);
      socket.off('error_message', onError);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      joinedRef.current = false;
      socket.disconnect();
    };
  }, [code]);

  const act = useCallback(async (event: string, payload: Record<string, unknown> = {}) => {
    setError(null);
    const ack = await emitAck(event, payload);
    if (!ack.ok) setError(ack.error.message);
    // The ack carries engine events; an auto-pass snapshot has diceValue
    // already cleared, so capture the rolled value here for the dice dock.
    const events = (ack as { events?: { type?: string; value?: number }[] }).events;
    const rolled = events?.find((e) => e.type === 'dice_rolled' && typeof e.value === 'number');
    if (rolled && typeof rolled.value === 'number') {
      const value = rolled.value;
      setLastRoll((prev) => ({ value, roller: loadGuest().name.trim() || 'You', seq: (prev?.seq ?? 0) + 1 }));
    }
    return ack;
  }, []);

  const game = snapshot?.game ?? null;
  const mySeat = snapshot?.yourSeat ?? loadRoomCred(code)?.seat ?? -1;

  // Disarm barrier targeting when phase/turn moves on.
  useEffect(() => {
    if (!game || game.currentSeat !== mySeat || game.phase !== 'waiting_for_roll') setBarrierArmed(false);
  }, [game, mySeat]);

  const barrierTargets = useMemo(() => {
    if (!barrierArmed || !game) return null;
    try { return legalBarrierSquares(game, mySeat); } catch { return []; }
  }, [barrierArmed, game, mySeat]);

  if (fatal) {
    return (
      <main className="page narrow room-page">
        <p className="royal-eyebrow">Private royal room</p>
        <h1>Couldn't join room {code}</h1>
        <div className="card form-card">
          <p className="error" role="alert">{fatal}</p>
          <Link className="btn btn-primary" to={`/r/${code}`}>Try the invite page</Link>
          <Link className="btn btn-secondary" to="/create">Create a new room</Link>
        </div>
      </main>
    );
  }
  if (!snapshot) {
    return (
      <main className="page narrow room-page">
        <p className="royal-eyebrow">Private royal room</p>
        <h1>Room {code}</h1>
        <p className="muted">Connecting… {connected ? '' : '(waiting for server)'}</p>
      </main>
    );
  }

  const { room } = snapshot;
  const isHost = room.hostSeat === mySeat;
  const mySeatInfo = room.seats[mySeat] ?? null;
  const inviteLink = `${window.location.origin}/r/${code}`;
  const names: Record<number, string> = {};
  room.seats.forEach((s) => { if (s) names[s.seat] = s.name; });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setError(`Copy this link: ${inviteLink}`); }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    `Join my ${room.settings.mode === 'magic' ? 'Magic' : 'Classic'} Ludo room! Tap to play: ${inviteLink} (code ${code})`,
  )}`;

  const leave = async () => {
    await act('leave_room');
    clearRoomCred(code);
    navigate('/');
  };

  const onPowerup = (type: PowerupType) => {
    if (type === 'barrier') { setBarrierArmed((v) => !v); return; }
    void act('use_powerup', { type });
  };

  const seatDetail = (seat: number): string | undefined => {
    if (!game) return undefined;
    const p = game.players.find((pl) => pl.seat === seat);
    if (!p) return undefined;
    const finished = p.tokens.filter((t) => t === 56).length;
    return `${finished}/4 home · ${p.captures} capture${p.captures === 1 ? '' : 's'}${p.forfeited ? ' · forfeited' : ''}`;
  };

  return (
    <main className="page room-page">
      {!connected && <p className="banner-warn" role="status">Reconnecting… your seat is held.</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {room.status === 'lobby' && (
        <section className="lobby">
          <div className="room-plaque">
            <p className="royal-eyebrow">Private royal room</p>
            <h1 className="room-code-big" aria-label={`Room code ${code}`}>{code}</h1>
            <p className="room-settings">
              <span className="setting-chip">{room.settings.mode === 'magic' ? '✦ Magic' : 'Classic'}</span>
              <span className="setting-chip">{room.settings.playerCount} players</span>
              <span className="setting-chip">{room.settings.turnTimerSeconds}s turns</span>
              {room.settings.botFill && <span className="setting-chip">Bots fill empty seats</span>}
            </p>
            <div className="share-row">
              <button type="button" className="btn btn-primary" onClick={copyLink}>
                {copied ? '✓ Link copied' : 'Copy invite link'}
              </button>
              <a className="btn btn-secondary" href={whatsapp} target="_blank" rel="noreferrer">Share on WhatsApp</a>
            </div>
            <p className="muted invite-hint">Friends tap the link, pick a name, and take a seat — no account needed.</p>
          </div>
          <div className="seat-grid">
            {room.seats.map((seat, i) => (
              <SeatCard key={i} seat={seat} seatIndex={i}
                isHost={room.hostSeat === i} isYou={mySeat === i}>
                {isHost && seat?.isBot && (
                  <button type="button" className="btn btn-small btn-secondary"
                    onClick={() => void act('remove_bot', { seat: i })}>Remove</button>
                )}
              </SeatCard>
            ))}
          </div>
          <div className="lobby-actions">
            <button type="button" className={`btn ${mySeatInfo?.ready ? 'btn-secondary' : 'btn-primary'} btn-big`}
              onClick={() => void act('ready', { ready: !mySeatInfo?.ready })}>
              {mySeatInfo?.ready ? '✓ Ready — tap to undo' : "I'm ready"}
            </button>
            {isHost && (
              <>
                <button type="button" className="btn btn-secondary"
                  disabled={!room.seats.some((s) => s === null)}
                  onClick={() => void act('add_bot')}>Add a bot</button>
                <button type="button" className="btn btn-primary btn-big"
                  onClick={() => void act('start_game')}>Start game</button>
              </>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => void leave()}>Leave room</button>
          </div>
          {!isHost && <p className="muted lobby-waiting">Waiting for the host to start the game…</p>}
          <ChatPanel messages={messages} disabled={!connected}
            onSend={(text) => void act('chat', { text })} />
        </section>
      )}

      {(room.status === 'playing' || room.status === 'finished') && game && (
        <section className="game-layout">
          <div className="game-main">
            <TurnBanner game={game} mySeat={mySeat} names={names} />
            <Board
              game={game} mySeat={mySeat}
              barrierTargets={barrierTargets}
              onTokenClick={(tokenId) => void act('move', { tokenId })}
              onCellClick={(globalSquare) => {
                setBarrierArmed(false);
                void act('use_powerup', { type: 'barrier', targetGlobalSquare: globalSquare });
              }}
            />
            <div className="game-controls">
              <div className="dice-dock">
                <Dice
                  value={game.diceValue}
                  canRoll={connected && game.currentSeat === mySeat && game.phase === 'waiting_for_roll'}
                  rollerLabel={names[game.currentSeat]}
                  lastRollOverride={lastRoll}
                  resetKey={`${code}-${room.status}`}
                  onRoll={() => { setBarrierArmed(false); void act('roll'); }}
                />
              </div>
              <PowerupTray game={game} mySeat={mySeat} barrierArmed={barrierArmed}
                onUse={onPowerup} onSkipPlusOne={() => void act('skip_plus_one')} />
            </div>
            {room.status === 'finished' && (
              <div className="card result-card">
                <p className="result-crown" aria-hidden="true">♛</p>
                <h2>{names[game.winnerSeat ?? -1] ?? 'Winner'} takes the crown</h2>
                <ol className="rankings">
                  {game.rankings.map((seat) => {
                    const p = game.players.find((pl) => pl.seat === seat);
                    return (
                      <li key={seat} className={seat === game.winnerSeat ? 'rank-winner' : undefined}>
                        <strong>{names[seat] ?? p?.name ?? `Seat ${seat + 1}`}</strong>
                        <span className="muted">{p?.captures ?? 0} capture{(p?.captures ?? 0) === 1 ? '' : 's'}</span>
                      </li>
                    );
                  })}
                </ol>
                <div className="share-row">
                  <button type="button" className="btn btn-primary btn-big"
                    onClick={() => void act('rematch')}>Rematch</button>
                  <button type="button" className="btn btn-secondary" onClick={() => void leave()}>Leave</button>
                </div>
              </div>
            )}
          </div>
          <aside className="game-side">
            <div className="seat-grid">
              {room.seats.map((seat, i) => seat && (
                <SeatCard key={i} seat={seat} seatIndex={i}
                  isHost={room.hostSeat === i} isYou={mySeat === i}
                  isCurrentTurn={game.currentSeat === i && game.phase !== 'game_over'}
                  detail={seatDetail(i)} />
              ))}
            </div>
            <ChatPanel messages={messages} disabled={!connected}
              onSend={(text) => void act('chat', { text })} />
            <button type="button" className="btn btn-ghost" onClick={() => void leave()}>
              Leave / forfeit
            </button>
          </aside>
        </section>
      )}
    </main>
  );
}
