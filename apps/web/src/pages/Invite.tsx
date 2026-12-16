import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import GuestPicker from '../components/GuestPicker';
import { loadGuest, loadRoomCred, saveGuest, saveRoomCred, type Guest } from '../lib/guest';
import { emitAck, SOCKET_URL } from '../lib/socket';
import type { JoinAck } from '../lib/types';

interface RoomInfo {
  code: string; status: string; mode: string; playerCount: number; joined: number; hostName: string;
}

export default function Invite() {
  const { code: rawCode = '' } = useParams();
  const code = rawCode.toUpperCase();
  const navigate = useNavigate();
  const [guest, setGuest] = useState<Guest>(loadGuest);
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alreadyIn = loadRoomCred(code) !== null;

  useEffect(() => {
    let cancelled = false;
    fetch(`${SOCKET_URL}/api/rooms/${encodeURIComponent(code)}`)
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404) { setLoadError('This room does not exist or has expired. Ask your friend for a fresh link.'); return; }
        if (!res.ok) { setLoadError('Could not load this room. Please try again.'); return; }
        setInfo((await res.json()) as RoomInfo);
      })
      .catch(() => { if (!cancelled) setLoadError('Could not reach the game server. Check your connection and retry.'); });
    return () => { cancelled = true; };
  }, [code]);

  const join = async () => {
    const name = guest.name.trim();
    if (!name) { setError('Please enter your name first.'); return; }
    setBusy(true); setError(null);
    saveGuest({ ...guest, name });
    const cred = loadRoomCred(code);
    const ack = await emitAck<JoinAck>('join_room', {
      code, name, avatar: guest.avatar,
      ...(cred ? { guestToken: cred.guestToken } : {}),
    });
    setBusy(false);
    if (!ack.ok) { setError(ack.error.message); return; }
    saveRoomCred(ack.code, { guestToken: ack.guestToken, seat: ack.seat });
    navigate(`/room/${ack.code}`);
  };

  return (
    <main className="page narrow">
      <div className="page-head">
        <span className="eyebrow">Private invite</span>
        <h1>You&rsquo;re invited!</h1>
        <p className="muted">Take your seat at the table — no sign-up, no download.</p>
        <div className="royal-divider" aria-hidden="true"><span /></div>
      </div>
      <div className="card form-card royal-form">
        {loadError && <p className="error" role="alert" style={{ marginTop: 0 }}>{loadError}</p>}
        <div className="invite-summary">
          {!info && !loadError && <p className="muted">Loading room {code}…</p>}
          {info && (
            <p>
              <strong>{info.hostName}</strong> invited you to a{' '}
              <strong>{info.mode === 'magic' ? 'Magic' : 'Classic'}</strong> game
              {info.status !== 'lobby' ? ' (game already started)' : ''}.
            </p>
          )}
          <div className="invite-meta">
            {info && (
              <>
                <span className="invite-chip">{info.mode === 'magic' ? 'Magic mode' : 'Classic mode'}</span>
                <span className="invite-chip">{info.joined}/{info.playerCount} players joined</span>
              </>
            )}
            <span className="invite-chip">Room&nbsp;<span className="code-display">{code}</span></span>
          </div>
        </div>
        {alreadyIn && (
          <p className="banner-warn" style={{ marginTop: 14 }}>
            You already have a seat in this room — joining again will reconnect you.
          </p>
        )}
        <GuestPicker guest={guest} onChange={setGuest} autoFocus />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary btn-big" disabled={busy || !!loadError} onClick={join}>
          {busy ? 'Joining…' : 'Join room'}
        </button>
        <p className="form-note">No sign-up, no download. <Link to="/create">Create your own room</Link> instead.</p>
      </div>
    </main>
  );
}
