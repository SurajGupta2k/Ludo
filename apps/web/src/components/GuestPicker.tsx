import { AVATARS, type Guest } from '../lib/guest';

interface Props {
  guest: Guest;
  onChange: (g: Guest) => void;
  autoFocus?: boolean;
}

export default function GuestPicker({ guest, onChange, autoFocus }: Props) {
  return (
    <div className="guest-picker">
      <label className="label" htmlFor="guest-name">Your name</label>
      <input
        id="guest-name"
        className="input"
        value={guest.name}
        maxLength={20}
        placeholder="e.g. Priya"
        autoFocus={autoFocus}
        autoComplete="nickname"
        onChange={(e) => onChange({ ...guest, name: e.target.value })}
      />
      <span className="label" id="avatar-label">Pick an avatar</span>
      <div className="avatar-row" role="radiogroup" aria-labelledby="avatar-label">
        {AVATARS.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={guest.avatar === a}
            aria-label={`Avatar ${a}`}
            className={`avatar-btn${guest.avatar === a ? ' selected' : ''}`}
            onClick={() => onChange({ ...guest, avatar: a })}
          >
            {a}
          </button>
        ))}
      </div>
      <p className="guest-preview" aria-live="polite">
        <span className="guest-preview-avatar" aria-hidden="true">{guest.avatar}</span>
        <span>
          {guest.name.trim()
            ? <>Playing as <strong>{guest.name.trim()}</strong></>
            : 'Your name and avatar appear in the lobby like this.'}
        </span>
      </p>
    </div>
  );
}
