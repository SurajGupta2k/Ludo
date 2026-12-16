import { Link } from 'react-router-dom';
import '../landing.css';

export default function HowToPlay() {
  return (
    <main className="page landing">
      <article className="landing-prose">
        <h1>How to play Classic Ludo</h1>
        <p>
          Ludo is a race. Each player has four tokens in their yard. Roll the
          dice, bring your tokens onto the track, travel once around the board,
          climb your home column, and finish all four in the centre before
          anyone else. Along the way you can capture rivals and send them back
          to their yard — and they will happily do the same to you.
        </p>

        <h2>The goal</h2>
        <p>
          Be the first player to move all four of your tokens from your yard,
          around the shared track, up your private home column, and into the
          centre. The match ends as soon as one player finishes; the remaining
          players are ranked by how far their tokens had travelled.
        </p>

        <h2>Starting a token: roll a six</h2>
        <p>
          Tokens begin in your yard. A token can only enter the track onto your
          coloured start square when you roll a <strong>6</strong>. If all your
          tokens are in the yard and you do not roll a six, your turn passes —
          frustrating, but everyone suffers it equally.
        </p>

        <h2>Moving and extra rolls</h2>
        <ul>
          <li>On your turn, roll once, then move one token forward by that many squares. Only tokens with a legal move can be chosen.</li>
          <li>Rolling a <strong>6</strong> earns an extra roll after you move.</li>
          <li><strong>Capturing</strong> a rival token earns an extra roll.</li>
          <li>Moving a token into the centre (<strong>finishing</strong> it) earns an extra roll.</li>
          <li>You can earn at most one extra roll from a single move, even if it both captures and finishes.</li>
        </ul>

        <h2>Three sixes in a row</h2>
        <p>
          Rolling sixes is powerful, so there is a limit: if you roll a third
          consecutive six, that roll is not played at all and your turn passes
          to the next player. Your earlier moves from that turn still stand.
        </p>

        <h2>Capturing</h2>
        <p>
          If your token lands exactly on a square occupied by a rival token,
          that rival is captured and sent back to its yard, where it must wait
          for another six to re-enter. Passing over a rival does nothing — only
          the landing square counts. Capturing also earns you an extra roll.
        </p>

        <h2>Safe squares (stars)</h2>
        <p>
          The four coloured start squares and the four star squares are safe:
          tokens resting there cannot be captured, and rival tokens may share
          the square peacefully. Park on a star when a rival is closing in
          behind you.
        </p>

        <h2>Blockades</h2>
        <p>
          Two or more of your tokens on the same ordinary (non-safe) square form
          a blockade. Rival tokens cannot land on it and cannot jump over it —
          they must wait until it moves. Blockades are a great way to protect a
          lead or to trap a rival behind you. Safe squares never form blockades.
        </p>

        <h2>The home column and exact finish</h2>
        <p>
          After travelling almost the full circuit, your tokens turn into your
          private home column — the coloured squares leading to the centre.
          Rivals can never enter it, so your tokens are safe there. To finish a
          token you need the <strong>exact roll</strong> to reach the centre:
          if your roll is too big, that token cannot move, so choose another
          token or wait for a smaller number.
        </p>

        <h2>Turn timers, timeouts and forfeits</h2>
        <p>
          Rooms have a turn timer chosen by the host (relaxed, normal, or fast)
          so games keep moving. If your timer runs out, the game rolls and
          moves for you automatically. Repeated timeouts — three in a match —
          count as a forfeit and your tokens leave the race. If your connection
          drops briefly, your seat is held and you can rejoin from the same
          device.
        </p>

        <h2>Playing in a private room</h2>
        <ol>
          <li>The host taps <Link to="/create">Create Room</Link>, picks Classic or Magic, 2 or 4 players, and a turn timer.</li>
          <li>The host shares the invite link or 6-character room code with friends — for example in a family chat group.</li>
          <li>Friends tap the link (or use <Link to="/join">Join with Code</Link>), enter a display name, and arrive in the lobby. No sign-up needed.</li>
          <li>Everyone taps Ready, the host starts the game, and empty seats can be filled with computer players if you want.</li>
          <li>When the match ends, tap Rematch to play again in the same room with the same friends.</li>
        </ol>

        <h2>Quick tips</h2>
        <ul>
          <li>Get tokens out of the yard early — a token on the track is a token that can capture.</li>
          <li>Count the distance to the rival behind you. If they are within six squares, consider moving to a safe star.</li>
          <li>Two tokens together are a wall; one token alone is a target.</li>
          <li>Near the end, spread your rolls: an exact finish matters more than racing one token far ahead.</li>
          <li>Try <Link to="/magic">Magic mode</Link> once you know the basics — power-ups reward bold captures and well-timed barriers.</li>
        </ul>

        <div className="landing-callout">
          <p>
            Ready to race? <Link to="/create">Create a room</Link> and share the
            link, or warm up first with a game <Link to="/computer">against the computer</Link>.
          </p>
        </div>
      </article>
    </main>
  );
}
