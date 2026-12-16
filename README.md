# Ludo Magic Rooms

**Working title.** An original, website-first Ludo game you play with friends
through private online rooms: tap a link, enter your name, and you're playing
in under 30 seconds. No download, no sign-up for the first game.

Two modes:

- **Classic** — standard Ludo: roll a 6 to leave the yard, capture opponents,
  safe squares, blockades, home column, exact roll to finish.
- **Magic** — Classic plus three power-ups earned from magic tiles and
  captures: **+1 Step**, **Barrier**, and **Magic Dice**.

2-player or 4-player rooms, optional bot fill, play-vs-computer mode,
quick chat/emotes, turn timers, reconnect with your seat held, and rematch
in the same room.

> This is an original product. It does not copy Ludo King, Ludo Talent, or
> any other game's code, assets, branding, or protocol. Brand name and
> domain are still to be decided (trademark + domain check before locking).

## Repository

Intended home: **<https://github.com/SurajGupta2k/Ludo>** (public, `main`
branch). This project root is kept push-ready for that repo: a proper
`.gitignore` (dependencies, build output, `.env`, logs), no secrets or
credentials in the tree, and `package-lock.json` included so installs are
reproducible. Nothing is pushed automatically — publishing there is a
deliberate, manual step.

## Features (MVP)

- Private rooms with a 6-character invite code and shareable invite link
  (`/r/:code`) — guest name/avatar only, saved locally in the browser
- Authoritative game server: dice, legal moves, captures, timers and
  power-ups are all decided server-side; clients only send intentions
- Classic + Magic modes, 2P/4P, turn-timer options, bot fill for empty seats
- Play vs Computer (local, same shared rules engine, no server needed)
- Quick chat / emotes in lobby and game (length-capped, rate-limited)
- Disconnect/reconnect: your seat is held and restored via a guest token
- Rematch from the result screen without recreating the room
- Mobile-first responsive board (full board visible, no scrolling in game),
  installable PWA (manifest + service worker)
- Accessibility basics: keyboard play, focus states, aria-live turn
  announcements, 44px+ tap targets, `prefers-reduced-motion` respected

## Architecture

```text
Browser (PWA, React + Vite + TypeScript)          http://localhost:5173
  Landing / create / join / invite / lobby / board / computer mode
        |  HTTPS (pages)                |  WebSocket (Socket.IO)
        v                               v
  Static web app                   Game server (Node + TS + Socket.IO)
  apps/web                         apps/server            :4000
                                   - rooms & lobbies (in-memory)
                                   - authoritative dice (crypto RNG)
                                   - turn timers, bots, reconnect
                                   - chat rate limits, idempotent actions
        \                               /
         \---- packages/engine --------/
               @ludo/engine: pure TypeScript rules engine, no runtime
               deps. Shared by server, bots, and client computer mode
               so the rules can never diverge.
```

Key design points:

- **Server-authoritative.** Clients emit intentions (`roll`, `move`,
  `use_powerup`, …) each with an `actionId` for idempotency; the server
  validates turn/phase/legality and broadcasts a full `room_state`
  snapshot after every change. If animation and state ever disagree,
  state wins.
- **One engine everywhere.** `@ludo/engine` is pure and deterministic
  given an RNG; the server supplies a secure RNG, tests supply a seeded
  or forced one, and Play vs Computer runs it locally in the browser.
- **Guest identity.** A server-issued `guestToken` is bound to your seat
  on join and stored in the browser; reconnecting with it restores the
  same seat and a fresh snapshot.
- The shared wire/engine contracts live in [`CONTRACTS.md`](./CONTRACTS.md).

## Repo layout & ownership

npm workspaces monorepo:

```text
website/
├── CONTRACTS.md            Shared contracts — read before changing anything
├── README.md               This file                       (Agent 5)
├── scripts/
│   └── smoke.mjs           End-to-end smoke test           (Agent 5)
├── docs/
│   └── QA-CHECKLIST.md     Manual + automated QA matrix    (Agent 5)
├── packages/
│   └── engine/             @ludo/engine — rules engine + tests   (Agent 1)
│       ├── src/
│       └── test/
└── apps/
    ├── server/             @ludo/server — Socket.IO game server  (Agent 2)
    │   ├── src/            (port 4000)
    │   └── test/
    └── web/                @ludo/web — React + Vite client       (Agents 3/4)
        ├── public/         PWA manifest, service worker, icons
        └── src/
            ├── components/ Board, dice, seats, chat        (Agent 3)
            ├── lib/        Socket client, guest storage    (Agent 3)
            └── pages/      Home/HowToPlay/Magic/Privacy/Terms (Agent 4)
                           Create/Join/Lobby/Game/Computer  (Agent 3)
```

Root config files (`package.json`, `tsconfig.base.json`, `CONTRACTS.md`)
are coordinator-owned. Don't change contracts without coordinator approval.

## Prerequisites

- **Node.js 20+** (developed on Node 24) and npm 10+
- A modern browser (Chrome/Edge/Safari/Firefox, current versions)
- No database or other services for local dev — rooms are in-memory

## Quick start

From the repo root (`website/`):

```bash
npm install          # install all workspaces
npm run dev          # server (:4000) + web (:5173) together
```

Then open <http://localhost:5173>.

### Run pieces separately

```bash
npm run dev:server   # game server only, http://localhost:4000 (tsx watch)
npm run dev:web      # web client only,  http://localhost:5173 (Vite)
```

### Test, build, smoke

```bash
npm test             # engine tests, then server tests
npm run test:engine  # engine only
npm run test:server  # server only
npm run build        # typecheck engine + server, production web build
npm run smoke        # end-to-end smoke test (server must already be running)
npm start            # run the game server (no watch)
```

The smoke test assumes a server is already up (it starts nothing itself):

```bash
npm run dev:server   # terminal 1
npm run smoke        # terminal 2 — add `npm run dev:web` too for the web check
```

It verifies `/health`, room create/join/ready/start over real sockets,
rejection of an out-of-turn action, a real roll + legal move, chat
delivery, disconnect/reconnect seat restore, `/api/rooms/:code`, and
(optionally) that the web app serves. See `scripts/smoke.mjs` header for
`SMOKE_SERVER_URL` / `SMOKE_WEB_URL` / `SMOKE_SKIP_WEB` overrides.
It prints PASS/FAIL per step and exits non-zero on failure.

### Production build / preview

```bash
npm run build                      # web bundle -> apps/web/dist/
npm --workspace @ludo/web run preview   # serve the built web app on :5173
PORT=4000 npm start                # game server
```

Notes: `apps/web/dist/` is a static bundle — serve it from any static
host/CDN in production, and point the client at the deployed game server
with `VITE_SOCKET_URL` **at build time** (Vite inlines it). The game
server is a long-lived Node process with WebSockets; it needs a host
that supports persistent connections (not plain static/serverless hosting
without WebSocket support). Behind a reverse proxy, forward WebSocket
upgrades and keep a room on one server process (sticky routing) until
rooms move to Redis (see Production next steps).

## URLs & ports (local dev)

| What | URL |
|---|---|
| Web app | <http://localhost:5173> |
| Game server | <http://localhost:4000> |
| Server health | <http://localhost:4000/health> → `{"ok":true}` |
| Room lookup API | `GET http://localhost:4000/api/rooms/:code` |
| Invite link | `http://localhost:5173/r/:code` |
| Lobby / game | `http://localhost:5173/room/:code` |

Web routes: `/` home, `/create`, `/join`, `/r/:code` invite,
`/room/:code` lobby+game, `/computer`, `/how-to-play`, `/magic`,
`/privacy`, `/terms`.

## How to play locally with two browsers

1. `npm run dev` from the repo root.
2. **Browser A** (your normal window): open <http://localhost:5173>,
   enter a name/avatar, **Create Room** — pick Classic or Magic, 2 or 4
   players, timer, bot fill — and create. You land in the lobby with a
   room code and invite link.
3. Copy the invite link (or the 6-character code).
4. **Browser B** (a second browser, or an incognito/private window so it
   gets its own guest identity): open the invite link, enter a different
   name, **Join Room**. (Or go to `/join` and type the code.)
5. Both players tap **Ready**; the host taps **Start Game**.
   With bot fill on, empty seats are filled by bots at start, so a 4P
   room works with just the two of you.
6. On your turn: tap the dice to roll, then tap a highlighted token to
   move. In Magic mode, use power-ups from the tray. Chat/emotes are in
   the chat panel. Refreshing a browser mid-game should restore your
   seat automatically.
7. After the game, either player can request a **Rematch** in the same
   room.

To play solo with no server at all: **Play vs Computer** on the home page.

## Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `PORT` | server | `4000` | Game server listen port |
| `VITE_SOCKET_URL` | web (build time) | `http://localhost:4000` | Socket.IO server URL the client connects to |
| `BOT_DELAY_MS` | server | `700` (capped at 10000) | Delay before a bot acts; lower it to speed up bot-heavy testing |
| `SMOKE_SERVER_URL` | smoke script | `http://localhost:4000` | Server the smoke test targets |
| `SMOKE_WEB_URL` | smoke script | `http://localhost:5173` | Web app the smoke test checks (setting it makes the web check required) |
| `SMOKE_SKIP_WEB` | smoke script | unset | Set to `1` to skip the web check |

Example — web client against a server on another machine/port:

```bash
PORT=4100 npm run dev:server
VITE_SOCKET_URL=http://localhost:4100 npm run dev:web
```

## Known limits (MVP)

- **In-memory rooms.** All room/match state lives in the server process.
  Restarting the server drops every room; there is no persistence,
  match history, or cross-instance scaling yet.
- **Guest only.** No accounts, profiles, stats, friends list, or saved
  progress. Identity is a name/avatar + guest token in browser storage;
  clearing storage (or switching devices) means a new identity, and a
  lost guest token means you can't reclaim a seat.
- **Private rooms only.** No public matchmaking, ranked play, or
  spectators. You need a code/link from the host.
- **No voice chat.** Quick chat/emotes (and short text) only.
- **One server process.** No load balancing across instances; a room
  lives entirely on the process that created it.
- English UI only at launch; no real-money play, coins, or purchases —
  power-ups are earned in-game only and are never sold for friend matches.

## Fairness note

Dice are rolled on the server with a cryptographically secure RNG
(Node `crypto`). No player's phone or browser can influence, predict, or
reroll a result — clients only ever send intentions, and the server
validates every move against the rules before applying it. The same
rules engine runs for humans and bots.

## Production next steps

1. **State & scale:** move room registry/presence to **Redis** (sticky
   routing so a room lives on one process, pub/sub across instances);
   **Postgres** for users, matches, append-only match-event log
   (replay/dispute resolution), results and stats.
2. **Hosting:** India region (e.g. Mumbai) for low latency, CDN for the
   static web bundle, TLS + abuse protection in front (e.g. Cloudflare),
   WebSocket-capable hosts for the game server, health checks + metrics
   + error tracking, and a load test with simulated rooms before launch.
3. **Brand:** final name + domain after trademark/domain checks; update
   PWA manifest, Open Graph tags (rich WhatsApp invite previews), and
   legal pages (privacy/terms) before public launch.
4. **Accounts (optional upgrade):** Google sign-in / phone OTP to save
   stats and themes — guest play stays first-class, never a sign-up wall
   on the invite screen.
5. **Moderation & safety:** profanity filter, mute/block/report,
   rate limits on room creation/joins/chat, join-attempt throttling to
   prevent code guessing, age-appropriate design, minimal guest data.
6. **Analytics:** invite→join, lobby→start, completion and rematch
   rates, disconnect/reconnect success, Magic-vs-Classic share, PWA
   installs; tune power-up grant rates and timer defaults from data.
7. **Fast follows:** Hindi localisation, spectator links, shareable
   result images, themes/cosmetics, voice chat via managed WebRTC,
   then native app wrap if retention is proven.

## QA

- Automated: `npm test` (engine + server unit/integration tests),
  `npm run smoke` (end-to-end socket flow against a running server).
- Manual: see [`docs/QA-CHECKLIST.md`](./docs/QA-CHECKLIST.md) for the
  full matrix (rules, rooms, reconnect, timers, magic, bots, responsive,
  accessibility, browsers, performance, PWA).
