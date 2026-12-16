import { Link } from 'react-router-dom';
import '../landing.css';

export default function Privacy() {
  return (
    <main className="page landing">
      <article className="landing-prose">
        <h1>Privacy Policy</h1>
        <p className="landing-updated">Last updated: 16 December 2026</p>
        <p>
          &ldquo;Ludo Magic Rooms&rdquo; is a working title for an original
          browser game currently in development. This policy explains, in plain
          language, what information the game uses in its current guest-only
          form, why, and how long it is kept. We collect as little as we can:
          you can play a full game with friends without creating an account.
        </p>

        <h2>Playing as a guest — no accounts in this version</h2>
        <p>
          There are no user accounts, passwords, or sign-ups in the current
          version. To join a room you choose a display name and an avatar.
          Please do not use your full real name or any sensitive information as
          your display name — other players in your room can see it.
        </p>

        <h2>What is stored on your device</h2>
        <ul>
          <li>
            <strong>Your guest name and avatar</strong> are saved in your
            browser&rsquo;s local storage so you do not have to type them again
            next time. They stay on your device until you clear your browser
            storage.
          </li>
          <li>
            <strong>A per-room guest token</strong> is stored locally when you
            join a room. It lets the server recognise your seat if your
            connection drops, so you can rejoin the same match. It is a random
            identifier for that room only — it is not an account and does not
            identify you across rooms.
          </li>
        </ul>

        <h2>What the game server holds</h2>
        <p>
          To run a match, the server keeps the room&rsquo;s live state in
          memory: the room code, player display names and avatars, seat and
          connection status, the board position, dice results, power-ups, and
          quick-chat messages sent during the game. This state exists so the
          game can be played fairly and so disconnected players can rejoin.
        </p>
        <p>
          Rooms are held <strong>in memory only</strong> in this version and are
          discarded when the room closes or the server restarts. We do not
          build a permanent profile, match history, or friends list for guest
          players. Standard technical logs (such as connection errors) may be
          kept briefly to operate and secure the service.
        </p>

        <h2>Chat</h2>
        <p>
          Quick-chat phrases and any messages you send are visible to players
          in your room and pass through the server to be delivered. Do not
          share personal information — phone numbers, addresses, passwords —
          in chat, even in a private room.
        </p>

        <h2>Cookies and local storage</h2>
        <p>
          The game uses browser local storage for the guest name, avatar, and
          per-room token described above, and may use a service worker cache so
          the game loads quickly and can be added to your home screen. We do
          not use advertising cookies or cross-site tracking cookies in this
          version. Clearing your browser&rsquo;s site data removes the locally
          stored items.
        </p>

        <h2>Analytics</h2>
        <p>
          Honest status: analytics are <strong>not yet active</strong> in this
          version. If we add privacy-respecting, aggregate analytics later
          (for example, counting how many rooms are created or games
          completed, without identifying individual guests), we will update
          this policy first and describe exactly what is measured.
        </p>

        <h2>Children</h2>
        <p>
          The game is designed to be family-friendly and guest play asks for no
          personal information. Children should play with a parent or
          guardian&rsquo;s knowledge, use a nickname rather than a real name,
          and only join rooms with people they know.
        </p>

        <h2>Your choices</h2>
        <ul>
          <li>Change or clear your guest name and avatar at any time; clearing browser site data removes them entirely.</li>
          <li>Leave a room at any time; the room&rsquo;s in-memory state is discarded when the room closes.</li>
          <li>Because guest play creates no account, there is no account data to export or delete.</li>
        </ul>

        <h2>Changes to this policy</h2>
        <p>
          If accounts, saved statistics, analytics, or other features are added,
          this policy will be updated and the &ldquo;last updated&rdquo; date
          above will change before those features collect anything new.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about privacy: <em>[contact email to be added before public launch]</em>.
          This placeholder will be replaced with a monitored address when the
          game opens beyond private testing.
        </p>

        <p>See also our <Link to="/terms">Terms of Use</Link>.</p>
      </article>
    </main>
  );
}
