# QA Checklist — Ludo Magic Rooms MVP

Manual + automated QA matrix for the website MVP. Work top to bottom
before a release; the **Type** column says how each item is covered:

- **Auto** — covered by `npm test` (engine/server tests) or
  `npm run smoke` (end-to-end socket flow). Still spot-check in the UI
  when the surrounding code changed.
- **Manual** — needs a human, a real browser/device, or judgement.
- **Auto+Manual** — logic is automated; presentation/UX needs eyes.

Setup for manual passes: `npm run dev` (web :5173, server :4000), two
browsers (one incognito) for room flows, plus a phone or device toolbar
for responsive checks. Tick items per build; note browser/device + build
date at the top of your run.

**Pre-launch acceptance bar** (from the design doc): invite-link →
playing in <30s on a mid-range Android on 4G; killing the browser
mid-turn and reopening restores the seat; duplicate taps never move a
token twice; a full 4P Magic game completes with barriers expiring
correctly; dice distribution over simulated matches is uniform.

---

## 1. Engine rules (Classic)

| # | Check | Type |
|---|---|---|
| 1.1 | Token needs a 6 to leave the yard; non-6 with all tokens in yard = no legal move, turn passes | Auto |
| 1.2 | Leaving the yard places token on its start square (progress 0); start squares are safe | Auto |
| 1.3 | Extra roll on rolling 6, on capture, and on finishing a token — max one extra roll per move (no stacking) | Auto |
| 1.4 | Three consecutive sixes: third six is not played, turn passes, no token moves for it | Auto |
| 1.5 | Capture: landing on opponent token(s) on a non-safe square sends them to yard; capture grants extra roll | Auto |
| 1.6 | Safe squares (4 starts + 4 stars: 0, 8, 13, 21, 26, 34, 39, 47) never capture; opponents coexist there | Auto |
| 1.7 | Blockade: 2+ opponent tokens on a non-safe square cannot be landed on **or passed over** | Auto |
| 1.8 | No blockade on safe squares (passing/landing always allowed there) | Auto |
| 1.9 | Own tokens may stack freely; stacking does not block own movement | Auto |
| 1.10 | Home column is private (opponents never enter); entry only after full lap | Auto |
| 1.11 | Exact roll required to finish (progress 56); overshoot is not a legal move | Auto |
| 1.12 | Win: first to finish all 4 tokens wins; rankings = winner, then others by total progress desc | Auto |
| 1.13 | 2P colours are opposite (red/yellow); 4P order red/green/yellow/blue; start offsets 0/13/26/39 | Auto |
| 1.14 | Illegal actions throw/reject with stable error codes (wrong seat, wrong phase, illegal token) and leave state unchanged | Auto |
| 1.15 | Board geometry: 52 track coords, yards, home columns, centre render where the engine says (`cellFor`/`TRACK_COORDS`) | Auto+Manual |
| 1.16 | UI explains blocked/illegal taps (e.g. "Need exact roll", "Blocked") instead of silently ignoring | Manual |
| 1.17 | Dice distribution uniform over many simulated rolls/matches (within tolerance) | Auto |

## 2. Magic mode & power-ups

| # | Check | Type |
|---|---|---|
| 2.1 | Landing on a magic square (4, 17, 30, 43) grants one random power-up | Auto |
| 2.2 | Capturing in Magic mode grants one random power-up | Auto |
| 2.3 | Inventory cap 2: no grant when full; tray UI shows held power-ups with labels | Auto+Manual |
| 2.4 | Max 1 power-up used per turn; second use in same turn rejected | Auto |
| 2.5 | **Magic Dice:** only while waiting to move; rerolls once; new legal moves recomputed | Auto |
| 2.6 | Magic Dice rerolled 6 still counts toward three-sixes (third six forfeits); non-6 resets the six counter | Auto |
| 2.7 | **Barrier:** only while waiting to roll; target must be non-safe, unoccupied, no existing barrier | Auto |
| 2.8 | Barrier blocks opponents landing **and** passing; owner passes freely | Auto |
| 2.9 | Barrier lasts 2 rounds, ticks down as owner's turn comes around, expires and is removed; marker renders with rounds left | Auto+Manual |
| 2.10 | Barrier cannot be placed on start/safe/home-column/occupied squares; UI only offers legal squares | Auto+Manual |
| 2.11 | **+1 Step:** offered only after a move, only if that token can legally advance 1; skip path works | Auto+Manual |
| 2.12 | +1 Step re-resolves capture/finish/grant once; extra-roll-or-next-turn then proceeds correctly (incl. when the original move earned an extra roll) | Auto |
| 2.13 | Power-ups never granted/usable in Classic mode; tray hidden in Classic | Auto+Manual |
| 2.14 | Full 4P Magic game completes end-to-end with barriers expiring (pre-launch bar) | Manual |
| 2.15 | Power-up icons are distinct by shape + label, not colour alone | Manual |

## 3. Room flow (create / join / lobby / start / rematch)

| # | Check | Type |
|---|---|---|
| 3.1 | Create room (Classic/Magic × 2P/4P × timer × botFill) returns 6-char unambiguous code (no 0/O/1/I) + seat + guestToken + snapshot | Auto (smoke covers 2P Classic) |
| 3.2 | Second client joins by code; both see each other in lobby seats with name/avatar/colour | Auto (smoke) + Manual |
| 3.3 | Invite link `/r/:code` shows host/mode/joined count, name entry, joins without sign-up wall | Manual |
| 3.4 | Join errors are inline and clear: wrong/expired code, room full, game already started | Auto+Manual |
| 3.5 | Ready toggles broadcast to all; host Start enabled only when enough ready / bots fill | Auto+Manual |
| 3.6 | Non-host cannot start; start with <2 players (and no bot fill) rejected | Auto |
| 3.7 | Host can add/remove bots in lobby; bot seats show bot badge and are ready | Auto+Manual |
| 3.8 | Bot fill at start fills empty seats; 4P room with 2 humans + botFill starts with 2 bots | Auto+Manual |
| 3.9 | Guest name/avatar persist across visits (localStorage); per-room token/seat stored per room code | Manual |
| 3.10 | Leave room frees the seat in lobby; host leaving transfers host or closes room with a clear message | Auto+Manual |
| 3.11 | Game over → result shows winner, rankings, captures; Rematch resets to lobby (requester + bots ready, others not), same settings | Auto+Manual |
| 3.12 | `GET /api/rooms/:code` returns code/status/mode/playerCount/joined/hostName; unknown code → 404 | Auto (smoke) |
| 3.13 | Duplicate action (same `actionId`, double-tap, retry) is idempotent — token never moves twice | Auto |
| 3.14 | Out-of-turn / wrong-phase actions rejected with `ok:false` and no state change | Auto (smoke) |
| 3.15 | Server never accepts client-supplied dice values / forced rolls | Auto |
| 3.16 | Chat: message delivered to other clients with seat/name/time; >80 chars trimmed/rejected; rate limit kicks in on spam | Auto (smoke: delivery) + Manual (limits) |
| 3.17 | Share actions work: copy link, copy code, WhatsApp share opens with invite text | Manual |

## 4. Reconnect & resilience

| # | Check | Type |
|---|---|---|
| 4.1 | Disconnect mid-game holds the seat; reconnect with guestToken restores same seat + snapshot | Auto (smoke) |
| 4.2 | Refresh browser mid-turn → back in same seat, correct phase/dice/legal moves | Manual |
| 4.3 | Kill browser/tab mid-game, reopen invite link → seat restored (pre-launch bar) | Manual |
| 4.4 | "Reconnecting…" banner shows on socket drop and clears on reconnect; board state resyncs (state wins over animation) | Manual |
| 4.5 | Wrong/foreign guestToken cannot steal another seat | Auto |
| 4.6 | Player who never reconnects: turn timer keeps game moving (auto roll/move); seat handling at game end is sane | Auto+Manual |
| 4.7 | Server restart drops rooms (known MVP limit) — client shows a clear error, not a frozen board | Manual |
| 4.8 | Rapid connect/disconnect flapping doesn't duplicate seats or corrupt state | Auto+Manual |
| 4.9 | Two tabs with same guest identity in same room behave sanely (no crash, one seat) | Manual |

## 5. Turn timers & forfeit

| # | Check | Type |
|---|---|---|
| 5.1 | Timer options (Relaxed 45s / Normal 25s / Fast 15s) apply per room; timer bar counts down from `turnDeadlineAt` | Auto+Manual |
| 5.2 | Timeout while waiting to roll → auto-roll; timeout while waiting to move → auto-move a legal token | Auto |
| 5.3 | Timeout during +1 Step prompt → auto-skip and play continues | Auto |
| 5.4 | 3 timeouts → player forfeits; game continues correctly for remaining players (incl. 2P ending) | Auto+Manual |
| 5.5 | Timer resets on extra roll / new turn; no timer runs during lobby or after game over | Auto |
| 5.6 | Client clock skew doesn't break the timer display (deadline is server-issued) | Manual |

## 6. Bots & Play vs Computer

| # | Check | Type |
|---|---|---|
| 6.1 | Bot acts after ~700ms, only on its turn, only legal moves (roll → move → power-up → skip+1 as applicable) | Auto+Manual |
| 6.2 | Bot heuristic sanity: leaves yard on 6, takes captures/finishes, prefers safe/home squares (no obviously suicidal default) | Auto |
| 6.3 | Bot-only seats don't stall: game with bots progresses without human input on bot turns | Auto+Manual |
| 6.4 | Play vs Computer starts instantly with no server; 2P/4P and Classic/Magic selectable | Manual |
| 6.5 | Computer mode uses same rules/board; human is seat 0; result + play-again work | Manual |
| 6.6 | Removing a bot mid-lobby / adding bots up to playerCount; cannot exceed seats | Auto |

## 7. Responsive & layout

Check each breakpoint in portrait + landscape where relevant; board must
be fully visible without scrolling during a game.

| # | Check | Type |
|---|---|---|
| 7.1 | **360px wide** (small Android): board square + fully visible, dice thumb-reachable, seats/timer/chat reachable, no horizontal scroll, tokens tappable | Manual |
| 7.2 | **768px** (tablet / large phone landscape): layout adapts, board centred, no overlap of tray/chat/seats | Manual |
| 7.3 | **Desktop ≥1280px:** board centred, seats around it, chat panel beside board, power-up tray under board | Manual |
| 7.4 | Stacked tokens (up to 4 on a square) shrink/offset and stay readable/tappable at 360px | Manual |
| 7.5 | Long names, 4P seats, barrier markers, chat bursts don't break layout or cover the board | Manual |
| 7.6 | Safe-area insets (notch/home bar) respected; no controls hidden under browser chrome | Manual |
| 7.7 | Rotate device mid-game: board rescales, state/turn preserved | Manual |
| 7.8 | Landing/create/join/invite/how-to-play/magic/privacy/terms readable at all three breakpoints | Manual |

## 8. Accessibility

| # | Check | Type |
|---|---|---|
| 8.1 | Full game playable by keyboard alone: Tab order logical, Space = roll, 1–4 = token (desktop), Enter/Space activates focused token/dice/buttons | Manual |
| 8.2 | Visible focus indicator on every interactive element; focus never lost on turn change/modal open/close | Manual |
| 8.3 | aria-live announces turn changes, dice result, captures, power-up grants, winner (without spamming) | Manual (screen reader spot-check) |
| 8.4 | Tokens/dice/power-ups have text labels (colour + shape/initial, not colour alone) | Manual |
| 8.5 | Text and essential UI meet WCAG AA contrast (4.5:1 body text) on board, seats, buttons, timer | Manual (contrast tool) |
| 8.6 | All tap targets ≥44×44px (dice, tokens incl. stacked, chat, ready/start, tray) | Manual |
| 8.7 | `prefers-reduced-motion`: dice/token/confetti animations reduced or removed; game still fully playable | Manual |
| 8.8 | Sound toggle works and persists; no essential info conveyed by sound/vibration alone | Manual |
| 8.9 | Zoom to 200% (browser) — content reflows, board still usable, no clipped controls | Manual |
| 8.10 | Forms (name, code) have labels; errors are text, not colour-only, and tied to fields | Manual |

## 9. Browser & device matrix

Run the golden path (create → invite → join → ready → start → roll/move →
chat → reconnect → rematch) on each; note versions.

| # | Target | Type |
|---|---|---|
| 9.1 | Chrome on Android (mid-range device, 4G) — invite→playing <30s | Manual |
| 9.2 | Chrome desktop (Windows/macOS/Linux) | Manual |
| 9.3 | Safari iOS (current + previous major) — WebSocket, PWA, safe areas | Manual |
| 9.4 | Safari macOS | Manual |
| 9.5 | Firefox desktop + Android | Manual |
| 9.6 | Edge desktop | Manual |
| 9.7 | In-app browsers (WhatsApp/Telegram link open) — join flow works or hands off cleanly | Manual |
| 9.8 | Slow/flaky network (throttled 3G, packet loss): reconnect banner, no double moves, eventual resync | Manual |

## 10. Performance sanity

| # | Check | Type |
|---|---|---|
| 10.1 | Landing interactive quickly on mid-range Android/4G (no multi-MB bundle; check Vite build output size) | Manual |
| 10.2 | Board animations smooth (~60fps) during dice roll, token hops, capture; no jank from snapshot re-renders | Manual |
| 10.3 | Many rooms on one server process (simulated clients) — latency stays playable, memory stable, no cross-room leakage | Auto (load script, pre-launch) |
| 10.4 | Long game (4P Magic to completion) — no memory growth, chat history bounded, timers don't drift | Manual |
| 10.5 | `npm run build` clean (typecheck + bundle); `npm test` green; `npm run smoke` green against running server+web | Auto |

## 11. PWA

| # | Check | Type |
|---|---|---|
| 11.1 | Manifest valid (name, icons incl. maskable, theme/background, display standalone); no console errors | Manual |
| 11.2 | Service worker registers in production build; app shell loads offline / on repeat visit | Manual |
| 11.3 | Install prompt/flow works on Android Chrome; installed app launches to home, join-by-link still works | Manual |
| 11.4 | iOS "Add to Home Screen" icon + launch look correct | Manual |
| 11.5 | New deploy doesn't strand users on a stale cached shell (SW update path) | Manual |
| 11.6 | Offline mid-game: clear reconnecting state; recovers when network returns (online play needs the server) | Manual |

## 12. Content, legal & safety

| # | Check | Type |
|---|---|---|
| 12.1 | How to Play page matches implemented Classic rules; Magic page matches power-up behaviour | Manual |
| 12.2 | Privacy + Terms pages present and accurate for guest data collected | Manual |
| 12.3 | Fairness note present (server-side secure dice); no real-money play anywhere | Manual |
| 12.4 | No copied assets/branding/text from other Ludo games; original art only | Manual |
| 12.5 | Chat abuse basics: length cap, rate limit, (profanity filter / mute / report if shipped) | Auto+Manual |
| 12.6 | Room codes unguessable enough + join attempts rate-limited | Auto+Manual |
