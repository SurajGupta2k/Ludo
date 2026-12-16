import { Link } from 'react-router-dom';
import '../landing.css';

/* Decorative, original mini-board: coloured yards, a cross-shaped track,
   tokens and a dice, all plain CSS shapes. Purely decorative. */
function MiniBoard() {
  // 9x9 grid: corners are yards, the cross is the track, centre is home.
  const cells: { cls: string; token?: string }[] = [];
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const inCross = (row >= 3 && row <= 5) || (col >= 3 && col <= 5);
      let cls = 'mb-cell';
      if (row === 4 && col === 4) cls += ' mb-centre';
      else if (inCross) {
        cls += ' mb-track';
        if ((row === 3 && col === 1) || (row === 1 && col === 5) || (row === 5 && col === 7) || (row === 7 && col === 3)) cls += ' mb-safe';
        if ((row === 4 && col === 2) || (row === 2 && col === 4) || (row === 4 && col === 6) || (row === 6 && col === 4)) cls += ' mb-magic';
        if (row === 4 && col >= 1 && col <= 3) cls += ' mb-red';
        if (col === 4 && row >= 1 && row <= 3) cls += ' mb-green';
        if (row === 4 && col >= 5 && col <= 7) cls += ' mb-yellow';
        if (col === 4 && row >= 5 && row <= 7) cls += ' mb-blue';
      } else if (row < 3 && col < 3) cls += ' mb-red';
      else if (row < 3 && col > 5) cls += ' mb-green';
      else if (row > 5 && col > 5) cls += ' mb-yellow';
      else cls += ' mb-blue';
      cells.push({ cls });
    }
  }
  const tokens: Record<number, string> = {
    10: 'red', 12: 'red', 16: 'green', 30: 'red', 37: 'green',
    43: 'yellow', 52: 'blue', 62: 'yellow', 70: 'blue',
  };
  const pips = [true, false, true, false, true, false, true, false, true];
  return (
    <div className="mini-board-wrap" aria-hidden="true">
      <div className="mini-board">
        <div className="mini-board-grid">
          {cells.map((cell, i) => (
            <div key={i} className={cell.cls}>
              {tokens[i] ? <span className={`mb-token mb-token-${tokens[i]}`} /> : null}
            </div>
          ))}
        </div>
        <div className="mb-dice">
          {pips.map((on, i) => (
            <span key={i} className={on ? 'mb-pip' : 'mb-pip mb-pip-off'} />
          ))}
        </div>
        <span className="mb-sparkle mb-sparkle-1" />
        <span className="mb-sparkle mb-sparkle-2" />
        <span className="mb-sparkle mb-sparkle-3" />
      </div>
    </div>
  );
}

const CrownIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-1.6 10H4.6L3 8z" /><path d="M5 21h14" />
  </svg>
);
const KeyIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="15" r="4.5" /><path d="M11.2 11.8L20 3" /><path d="M16.5 6.5l3 3M13.8 9.2l2.2 2.2" />
  </svg>
);
const BotIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="9" width="16" height="11" rx="3" /><path d="M12 9V4" /><circle cx="12" cy="3.2" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="9" cy="14" r="1.3" fill="currentColor" stroke="none" /><circle cx="15" cy="14" r="1.3" fill="currentColor" stroke="none" />
    <path d="M9.5 17.5h5" />
  </svg>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 19h4l8-8" /><path d="M13 6l5 5" /><path d="M18 3v4M16 5h4" />
  </svg>
);
const BarrierIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3z" /><path d="M9 12h6" />
  </svg>
);
const DiceIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <circle cx="8.5" cy="8.5" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="15.5" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="8.5" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="8.5" cy="15.5" r="1.6" fill="currentColor" stroke="none" />
  </svg>
);

export default function Home() {
  return (
    <main className="page landing">
      <section className="landing-hero" aria-labelledby="home-heading">
        <div>
          <span className="landing-eyebrow">Private rooms · Classic &amp; Magic</span>
          <h1 id="home-heading">Play Ludo with friends in <span className="gold-word">under 30 seconds</span></h1>
          <p className="landing-lede">
            Tap a link, enter your name, and race your four tokens home. No download
            and no sign-up for your first game — create a private room, share the
            invite link or code, and play classic rules or Magic mode power-ups.
          </p>
          <div className="landing-ctas">
            <Link className="lobby-action lobby-action-primary" to="/create" aria-label="Create a private Ludo room and get an invite link">
              <span className="lobby-action-icon"><CrownIcon /></span>
              <span className="lobby-action-text">
                <span className="lobby-action-title">Create Room</span>
                <span className="lobby-action-sub">Host a private game &amp; share the invite</span>
              </span>
              <span className="lobby-action-arrow" aria-hidden="true">›</span>
            </Link>
            <Link className="lobby-action lobby-action-secondary" to="/join" aria-label="Join a friend's Ludo room using a room code">
              <span className="lobby-action-icon"><KeyIcon /></span>
              <span className="lobby-action-text">
                <span className="lobby-action-title">Join with Code</span>
                <span className="lobby-action-sub">Enter the 6-character room code</span>
              </span>
              <span className="lobby-action-arrow" aria-hidden="true">›</span>
            </Link>
            <Link className="lobby-action lobby-action-secondary" to="/computer" aria-label="Play Ludo against the computer right away">
              <span className="lobby-action-icon"><BotIcon /></span>
              <span className="lobby-action-text">
                <span className="lobby-action-title">Play vs Computer</span>
                <span className="lobby-action-sub">Jump straight in, solo</span>
              </span>
              <span className="lobby-action-arrow" aria-hidden="true">›</span>
            </Link>
          </div>
          <p className="landing-note">
            <span>Free to play</span>
            <span>2 or 4 players</span>
            <span>No sign-up</span>
            <span>Phone &amp; desktop browser</span>
          </p>
        </div>
        <MiniBoard />
      </section>

      <section className="landing-section" aria-labelledby="modes-heading">
        <h2 id="modes-heading">Two ways to play</h2>
        <p className="landing-sub">Pick the mood when you create the room. Everyone in the room plays by the same rules.</p>
        <div className="grid-cards">
          <article className="card landing-card landing-mode-classic">
            <span className="landing-tag">Classic</span>
            <h3>The game you grew up with</h3>
            <p>
              Roll a six to leave the yard, capture rivals, hide on safe stars,
              build blockades, and bring all four tokens home with an exact roll.
              Pure Ludo, no extras.
            </p>
            <p className="landing-mode-actions">
              <Link to="/create">Create a room ›</Link>
              <Link to="/how-to-play">Read the Classic rules</Link>
            </p>
          </article>
          <article className="card landing-card landing-mode-magic">
            <span className="landing-tag">Magic</span>
            <h3>Classic, with power-ups</h3>
            <p>
              Land on a magic tile or capture a rival to earn a power-up: step one
              extra square, raise a barrier, or reroll the dice. Timing one well
              can turn the whole match.
            </p>
            <p className="landing-mode-actions">
              <Link to="/create">Create a room ›</Link>
              <Link to="/magic">See how Magic mode works</Link>
            </p>
          </article>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="how-heading">
        <h2 id="how-heading">How it works</h2>
        <div className="grid-cards landing-steps">
          <article className="card landing-card landing-step">
            <h3>Create your room</h3>
            <p>Choose Classic or Magic, 2 or 4 players, and a turn timer. You get a private invite link and a short room code.</p>
          </article>
          <article className="card landing-card landing-step">
            <h3>Share the link</h3>
            <p>Send it to your friends or family group. They tap, type a display name, and land straight in your lobby — no account needed.</p>
          </article>
          <article className="card landing-card landing-step">
            <h3>Ready up and play</h3>
            <p>When everyone is ready, the host starts the game. Chat with quick phrases, and rematch in the same room when it ends.</p>
          </article>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="powerups-heading">
        <h2 id="powerups-heading">Magic power-ups</h2>
        <p className="landing-sub">
          In Magic mode you can hold up to two power-ups and use one per turn.
          They are earned in play — never bought — so friend matches stay fair.
        </p>
        <div className="grid-cards">
          <article className="card landing-card">
            <div className="landing-power-icon landing-power-plus"><PlusIcon /></div>
            <h3>+1 Step</h3>
            <p>After moving, nudge the same token one extra square. Perfect for reaching a safe star, landing a capture, or finishing exactly.</p>
          </article>
          <article className="card landing-card">
            <div className="landing-power-icon landing-power-barrier"><BarrierIcon /></div>
            <h3>Barrier</h3>
            <p>Raise a wall on the track that rivals cannot land on or pass for two rounds. You can stroll through your own barrier.</p>
          </article>
          <article className="card landing-card">
            <div className="landing-power-icon landing-power-dice"><DiceIcon /></div>
            <h3>Magic Dice</h3>
            <p>Rolled a one at the worst moment? Reroll once before you move and take the new number, whatever it is.</p>
          </article>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="fair-heading">
        <div className="landing-fairness">
          <h2 id="fair-heading">Fair dice, guaranteed by the server</h2>
          <p>
            Every roll is generated on our game server using a secure random
            number generator — nobody&rsquo;s phone can change, predict, or reroll
            a result. The server also checks every move against the rules, so a
            token can only move where the dice and the board allow. If your
            connection drops, your seat is held and you can rejoin the same room.
          </p>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="faq-heading">
        <h2 id="faq-heading">Frequently asked questions</h2>
        <div className="landing-faq">
          <details>
            <summary>Do I need to download an app?</summary>
            <p>No. Ludo Magic Rooms runs in your mobile or desktop browser. You can optionally add it to your home screen for one-tap access, but it is never required to play.</p>
          </details>
          <details>
            <summary>Do I need to sign up?</summary>
            <p>No sign-up is needed for your first game. Just enter a display name and pick an avatar; they are saved on your device so joining next time is even faster.</p>
          </details>
          <details>
            <summary>How many players can join a room?</summary>
            <p>Rooms are for 2 or 4 players. Empty seats can be filled with computer players if your group is short a person, and you can also play solo against the computer.</p>
          </details>
          <details>
            <summary>Is it free?</summary>
            <p>Yes — creating rooms and playing with friends is free, and there is no real-money play. Magic power-ups are earned during the game and cannot be bought.</p>
          </details>
          <details>
            <summary>What happens if I get disconnected?</summary>
            <p>Your seat is held for you. Reopen the invite link or room page on the same device and you will rejoin the match where you left off.</p>
          </details>
        </div>
      </section>

      <footer className="landing-footer">
        <nav aria-label="More about Ludo Magic Rooms">
          <Link to="/how-to-play">How to Play</Link>
          <Link to="/magic">Magic Mode</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
        <p>
          &ldquo;Ludo Magic Rooms&rdquo; is a working title for this original game,
          made for playing with friends and family. Final name to be confirmed.
        </p>
      </footer>
    </main>
  );
}
