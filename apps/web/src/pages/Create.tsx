import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Mode } from '@ludo/engine';
import GuestPicker from '../components/GuestPicker';
import { loadGuest, saveGuest, saveRoomCred, type Guest } from '../lib/guest';
import { emitAck } from '../lib/socket';
import type { JoinAck } from '../lib/types';

function OptionGroup<T extends string | number>(props: {
  label: string; value: T; options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="option-group">
      <legend className="label">{props.label}</legend>
      <div className="option-row">
        {props.options.map((o) => (
          <button
            key={String(o.value)} type="button"
            className={`btn btn-option${props.value === o.value ? ' selected' : ''}`}
            aria-pressed={props.value === o.value}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
            {o.hint && <small>{o.hint}</small>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function Create() {
  const navigate = useNavigate();
  const [guest, setGuest] = useState<Guest>(loadGuest);
  const [mode, setMode] = useState<Mode>('magic');
  const [playerCount, setPlayerCount] = useState<2 | 4>(4);
  const [timer, setTimer] = useState(25);
  const [botFill, setBotFill] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const name = guest.name.trim();
    if (!name) { setError('Please enter your name first.'); return; }
    setBusy(true); setError(null);
    saveGuest({ ...guest, name });
    const ack = await emitAck<JoinAck>('create_room', {
      name, avatar: guest.avatar, mode, playerCount,
      turnTimerSeconds: timer, botFill,
    });
    setBusy(false);
    if (!ack.ok) { setError(ack.error.message); return; }
    saveRoomCred(ack.code, { guestToken: ack.guestToken, seat: ack.seat });
    navigate(`/room/${ack.code}`);
  };

  return (
    <main className="page narrow">
      <div className="page-head">
        <span className="eyebrow">Host a game</span>
        <h1>Create a room</h1>
        <p className="muted">Pick your settings, then share the invite link with friends. No sign-up needed.</p>
        <div className="royal-divider" aria-hidden="true"><span /></div>
      </div>
      <div className="card form-card royal-form">
        <GuestPicker guest={guest} onChange={setGuest} autoFocus />
        <OptionGroup label="Mode" value={mode} onChange={setMode} options={[
          { value: 'classic', label: 'Classic', hint: 'The original rules' },
          { value: 'magic', label: 'Magic', hint: 'Power-ups & barriers' },
        ]} />
        <OptionGroup label="Players" value={playerCount} onChange={(v) => setPlayerCount(v as 2 | 4)} options={[
          { value: 2, label: '2 players', hint: 'Head to head' },
          { value: 4, label: '4 players', hint: 'Full table' },
        ]} />
        <OptionGroup label="Turn timer" value={timer} onChange={setTimer} options={[
          { value: 45, label: 'Relaxed', hint: '45s' },
          { value: 25, label: 'Normal', hint: '25s' },
          { value: 15, label: 'Fast', hint: '15s' },
        ]} />
        <label className="toggle-row">
          <input type="checkbox" checked={botFill} onChange={(e) => setBotFill(e.target.checked)} />
          <span>
            Fill empty seats with bots
            <small>Start right away, even if friends are still joining.</small>
          </span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary btn-big" disabled={busy} onClick={submit}>
          {busy ? 'Creating…' : 'Create & get invite link'}
        </button>
        <p className="form-note">You will get a private invite link and a 6-character room code to share.</p>
      </div>
    </main>
  );
}
