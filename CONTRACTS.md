# Shared contracts — Ludo Magic Rooms MVP (working title)

All agents MUST code against this file. Do not change contracts without coordinator approval.
Original product only; do not copy Ludo King/Ludo Talent code, assets, branding, or protocol wholesale.

## Monorepo layout & ownership
- `packages/engine/` — Agent 1: shared game engine + tests. Package name `@ludo/engine`.
- `apps/server/` — Agent 2: authoritative Socket.IO server + tests. Package `@ludo/server`.
- `apps/web/src/components/`, `apps/web/src/pages/Game*|Lobby*|Create*|Join*|Computer*`, `apps/web/src/lib/` — Agent 3: board + room flow.
- `apps/web/src/pages/Home*|HowToPlay*|Magic*|Privacy*|Terms*`, `apps/web/public/`, landing/styles polish — Agent 4.
  - Agent 3 owns `apps/web/src/App.tsx`, `main.tsx`, `styles.css` base; Agent 4 may add `src/landing.css` imported by its pages only.
- `scripts/`, `README.md`, `docs/` — Agent 5: QA/devops/docs.
- Root config files — coordinator only.

## Engine API (`@ludo/engine`, pure TypeScript, no runtime deps)
Exports (exact names):
```ts
export type Colour = 'red'|'green'|'yellow'|'blue';
export type Mode = 'classic'|'magic';
export type PowerupType = 'plus_one'|'barrier'|'magic_dice';
export type Phase = 'waiting_for_roll'|'waiting_for_move'|'waiting_for_plus_one'|'game_over';
export interface GameConfig { mode: Mode; playerCount: 2|4; turnTimerSeconds: number; }
export interface PlayerState { seat:number; colour:Colour; name:string; isBot:boolean; connected:boolean;
  tokens:number[]; powerups:PowerupType[]; captures:number; finishedRank:number|null; timeouts:number; forfeited:boolean; }
export interface Barrier { id:string; ownerSeat:number; globalSquare:number; roundsLeft:number; }
export interface GameState { matchId:string; mode:Mode; config:GameConfig; phase:Phase; currentSeat:number;
  diceValue:number|null; legalTokenIds:number[]; consecutiveSixes:number; powerupUsedThisTurn:boolean;
  lastMovedTokenId:number|null; extraRollPending:boolean; sequence:number; turnDeadlineAt:number|null;
  players:PlayerState[]; barriers:Barrier[]; winnerSeat:number|null; rankings:number[]; lastEvent:string; }
export interface GameEvent { type:string; seat?:number; tokenId?:number; value?:number; message:string; [k:string]:unknown }
export class GameError extends Error { code:string }
export const START_OFFSET: Record<Colour,number>; // red 0 green 13 yellow 26 blue 39
export const SAFE_SQUARES: number[]; // [0,8,13,21,26,34,39,47]
export const MAGIC_SQUARES: number[]; // [4,17,30,43]
export const TRACK_COORDS: {row:number;col:number}[]; // 52 entries, index=global square
export function createGame(opts:{matchId?:string;mode:Mode;playerCount:2|4;turnTimerSeconds?:number;
  players:{name:string;isBot?:boolean}[];now?:number}): GameState;
export function globalSquare(colour:Colour, progress:number): number|null;
export function cellFor(colour:Colour, progress:number, tokenId?:number): {row:number;col:number};
export function legalMoves(state:GameState, seat:number, dice:number): number[];
export function legalBarrierSquares(state:GameState, seat:number): number[];
export function rollDice(state:GameState, seat:number, opts?:{rng?:()=>number;now?:number;forcedValue?:number}): GameEvent[];
export function applyMove(state:GameState, seat:number, tokenId:number, opts?:{rng?:()=>number;now?:number}): GameEvent[];
export function usePowerup(state:GameState, seat:number, type:PowerupType,
  opts?:{targetGlobalSquare?:number;rng?:()=>number;now?:number;forcedValue?:number}): GameEvent[];
export function skipPlusOne(state:GameState, seat:number, opts?:{now?:number}): GameEvent[];
export function chooseBotToken(state:GameState, seat:number, rng?:()=>number): number|null;
export function forfeitPlayer(state:GameState, seat:number, opts?:{now?:number}): GameEvent[];
```
Semantics:
- Token progress: -1 yard, 0 start, 1..50 track, 51..55 home column, 56 finished. 2P colours red/yellow; 4P red/green/yellow/blue.
- Board geometry: TRACK_COORDS[0]=(6,1), then clockwise as in internal-logic doc; home columns red row7 col1-5, green col7 row1-5, yellow row7 col13-9, blue col7 row13-9; yards red TL, green TR, yellow BR, blue BL; cellFor(-1,tokenId) gives distinct yard slot; cellFor(56) centre area.
- Functions mutate `state`, increment `sequence`, set `lastEvent`, return events; invalid action throws GameError with stable `code`.
- `forcedValue` is for tests/bot simulation only; server must never accept it from clients.
- Extra roll on 6/capture/finish, max one per move. Three consecutive sixes: third not played, turn passes.
- Blockade: 2+ opponent tokens on same non-safe square cannot be landed on or passed. Safe squares never capture, no blockade there.
- Magic: landing on MAGIC_SQUARES or capturing grants one random power-up (rng) if inventory <2. Max 1 use/turn.
  - `magic_dice`: only waiting_for_move; reroll once; new 6 increments consecutiveSixes (3 => forfeit roll, turn passes), non-6 resets it to 0.
  - `barrier`: only waiting_for_roll, target from legalBarrierSquares (non-safe, unoccupied, no existing barrier); roundsLeft=2, ticks down when owner's turn comes around again, removed at 0; opponents cannot land/pass, owner can.
  - `plus_one`: after applyMove, if magic + has plus_one + not used power-up this turn + moved token can legally advance 1, phase=`waiting_for_plus_one` (extraRollPending records whether extra roll was earned). usePowerup('plus_one') advances + re-resolves capture/finish/grant once, then extra-roll-or-next. skipPlusOne proceeds without it.
- Win: first player all tokens 56 => phase game_over, winnerSeat, rankings = winner first then others by total progress desc.
- Bot: heuristic scoring (finish/capture/leave yard/safe/home/blockade/danger), legal moves only.

## Socket protocol (server port 4000, web port 5173)
Client emits (all with ack callback returning `{ok:true,...}` or `{ok:false,error:{code,message}}`):
- `create_room {name,avatar,mode,playerCount,turnTimerSeconds,botFill,actionId}` -> ack `{code,seat,guestToken,snapshot}`
- `join_room {code,name,avatar,guestToken?,actionId}` -> ack `{code,seat,guestToken,snapshot}` (guestToken rebinds seat on reconnect)
- `ready {ready,actionId}`, `start_game {actionId}`, `add_bot {actionId}`, `remove_bot {seat,actionId}`
- `roll {actionId}`, `move {tokenId,actionId}`, `use_powerup {type,targetGlobalSquare?,actionId}`, `skip_plus_one {actionId}`
- `chat {text,actionId}` (quick phrases/emotes; server trims, max 80 chars, rate-limits)
- `leave_room {actionId}`, `rematch {actionId}`, `sync_room {actionId}` -> ack `{snapshot}`
Server broadcasts to room:
- `room_state {snapshot}` after any lobby/game change (snapshot is authoritative; simple & robust for MVP)
- `chat_message {seat,name,text,at}`
- `error_message {code,message}` (also ack errors)
Snapshot shape:
```ts
{ room:{code:string;hostSeat:number;status:'lobby'|'playing'|'finished';
    settings:{mode:Mode;playerCount:2|4;turnTimerSeconds:number;botFill:boolean};
    seats:({seat:number;name:string;avatar:string;colour:Colour;isBot:boolean;connected:boolean;ready:boolean}|null)[]},
  game:GameState|null, yourSeat:number }
```
HTTP: `GET /health` -> `{ok:true}`; `GET /api/rooms/:code` -> `{code,status,mode,playerCount,joined,hostName}` or 404.
Server: in-memory rooms (document Redis/Postgres as production next step), secure RNG dice (crypto), turn timers with auto roll/move/skip-plus-one, 3 timeouts => forfeit, bots act after ~700ms, disconnect holds seat, idempotent actionId per guest (ignore duplicates), room code 6 chars unambiguous alphabet.
Rematch: from finished, resets room to lobby, clears game, requester ready=true, others ready=false (bots ready=true).

## Web client
- React+Vite+TS, react-router-dom. Routes: `/` Home, `/create`, `/join`, `/r/:code` invite, `/room/:code` lobby+game (board shown when playing/finished), `/computer`, `/how-to-play`, `/magic`, `/privacy`, `/terms`.
- Guest name/avatar in localStorage (`ludo-guest`), per-room guestToken+seat in sessionStorage/localStorage (`ludo-room-<CODE>`).
- Socket URL: `import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:4000'`.
- Board: 15x15 CSS grid using engine TRACK_COORDS/cellFor/SAFE/MAGIC; tokens as buttons when legal; barrier markers; power-up tray; dice button; turn timer bar from turnDeadlineAt; chat/emotes; result + rematch.
- Play vs Computer: local engine state, human seat 0, bots via chooseBotToken, same board component if practical.
- PWA: manifest + service worker in public/, registered in main.tsx (production only is fine).
