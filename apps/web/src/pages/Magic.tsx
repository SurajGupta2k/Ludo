import { Link } from 'react-router-dom';
import '../landing.css';

export default function Magic() {
  return (
    <main className="page landing">
      <article className="landing-prose">
        <h1>Magic mode: Ludo with power-ups</h1>
        <p>
          Magic mode plays by all the <Link to="/how-to-play">Classic rules</Link> —
          sixes to leave the yard, captures, safe stars, blockades, exact
          finishes — and adds one twist: power-ups you earn during the match
          and spend at the perfect moment. A player who is behind can claw
          their way back, and a player who is ahead can never quite relax.
        </p>

        <h2>How you earn power-ups</h2>
        <ul>
          <li><strong>Magic tiles:</strong> four glowing squares sit on the shared track. Land exactly on one and you receive a random power-up.</li>
          <li><strong>Captures:</strong> sending a rival token back to its yard also grants a random power-up, on top of the usual extra roll.</li>
        </ul>
        <p>
          Which power-up you receive is random and decided by the server, so
          nobody can choose or predict their next gift.
        </p>

        <h2>The limits that keep it fair</h2>
        <ul>
          <li>You can hold at most <strong>two power-ups</strong> at a time. If your tray is full, landing on a magic tile or capturing grants nothing — spend one first.</li>
          <li>You can use at most <strong>one power-up per turn</strong>, however many you hold.</li>
          <li>Power-ups are only ever earned in play. They cannot be bought with real money, so friend matches are decided by dice and decisions, not wallets.</li>
        </ul>

        <h2>The three power-ups</h2>

        <h3>+1 Step</h3>
        <p>
          After you move a token normally, +1 Step nudges that same token one
          extra square forward, as long as the extra step is legal (it cannot
          jump a blockade or overshoot the finish). The extra square fully
          counts: it can capture a rival, land on a magic tile, reach a safe
          star, or finish the token in the centre.
        </p>
        <p>
          <em>Example:</em> you roll a 4 and land one square behind a rival.
          Spend +1 Step, step onto their square, and capture them — and because
          you captured, you still earn your extra roll.
        </p>
        <p>
          You are offered +1 Step right after your move, and you may decline it
          and save it for a better moment.
        </p>

        <h3>Barrier</h3>
        <p>
          At the start of your turn, before rolling, you may raise a barrier on
          an empty ordinary track square. While it stands, rival tokens cannot
          land on that square and cannot pass over it — exactly like a
          blockade. Your own tokens pass through freely.
        </p>
        <ul>
          <li>A barrier lasts for <strong>two rounds</strong>, then it always expires and disappears. It can delay rivals, never trap them forever.</li>
          <li>It cannot be placed on a start square, a safe star, a home column, or a square already occupied by any token or another barrier.</li>
          <li>Because you place it before rolling, a barrier is a planning tool: wall off the square in front of a rival who is chasing you, or guard the approach to your home column.</li>
        </ul>
        <p>
          <em>Example:</em> a rival is three squares behind your leading token.
          Drop a barrier right in front of them and their next roll — even a
          six — cannot reach you. By the time it expires, you are safely home.
        </p>

        <h3>Magic Dice</h3>
        <p>
          After rolling, before you move, Magic Dice lets you throw that roll
          away and reroll once. You must play the new number, whatever it is —
          it is a second chance, not a choice between two numbers.
        </p>
        <p>
          <em>Example:</em> you need a 6 to bring your last token out of the
          yard and roll a 1. Spend Magic Dice, reroll, and hope. If the reroll
          is a 6, your token enters the track and you earn the usual extra roll.
        </p>
        <h3>Magic Dice and the three-sixes rule</h3>
        <p>
          Magic Dice does not dodge the three-consecutive-sixes penalty. A
          rerolled six still counts as a six in your streak: if it is your
          third six in a row, the roll is not played and your turn passes, just
          as in Classic. A rerolled non-six resets your sixes streak to zero.
          Spend it with that in mind when you are already on two sixes.
        </p>

        <h2>Fairness in Magic mode</h2>
        <div className="landing-callout">
          <p>
            Dice rolls and power-up grants are generated on our game server
            with a secure random number generator. No phone can influence them,
            power-ups cannot be purchased, and every player earns them under
            the same rules and limits. The only advantage available is better
            timing.
          </p>
        </div>

        <h2>Strategy notes</h2>
        <ul>
          <li>Do not sit on two power-ups forever — a full tray wastes every magic tile and capture grant.</li>
          <li>Save Magic Dice for turns where the roll really matters: leaving the yard, an exact finish, or escaping a capture.</li>
          <li>A barrier is strongest in a narrow moment: right ahead of a chaser, or covering the square a rival needs for an exact finish approach.</li>
          <li>+1 Step is quietly the most flexible: one square is often the difference between danger and a safe star.</li>
        </ul>

        <p>
          Ready to try it? <Link to="/create">Create a Magic room</Link> and
          invite your friends, or practise first{' '}
          <Link to="/computer">against the computer</Link>.
        </p>
      </article>
    </main>
  );
}
