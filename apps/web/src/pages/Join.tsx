import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

export default function Join() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const clean = code.trim().toUpperCase();
    if (clean.length !== 6) { setError('Room codes are 6 characters — check the code and try again.'); return; }
    navigate(`/r/${clean}`);
  };

  return (
    <main className="page narrow">
      <h1>Join a room</h1>
      <p className="muted">Enter the 6-character code your friend shared.</p>
      <div className="card form-card">
        <label className="label" htmlFor="room-code">Room code</label>
        <input
          id="room-code" className="input input-code" value={code} autoFocus
          maxLength={6} autoCapitalize="characters" autoComplete="off" spellCheck={false}
          placeholder="K7PX4M"
          onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setError(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary btn-big" onClick={submit}>Continue</button>
        <p className="muted">No code yet? <Link to="/create">Create your own room</Link> or <Link to="/computer">play vs computer</Link>.</p>
      </div>
    </main>
  );
}
