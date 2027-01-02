# ARCHITECTURE.md

How LEAP fits together. Game rules and constants are in `GAME_RULES.md`. Hard rules are in `AGENTS.md`.

## 1. Big picture

```
Browser (React, hosted on Vercel)
   |-- login ----------------------> Supabase Auth
   |-- live game (Socket.IO) ------> Node server (hosted on Render)
                                          |
                                          '-- saves results --> Supabase database
```

- The browser logs in through Supabase and receives an access token.
- The browser connects to the Node server and sends the token. The server verifies it.
- The Node server runs all games and is the **only** thing that writes XP and match results.

## 2. Hosting and environments

- Development: everything runs locally (`npm run dev`).
- Deployed demo: client on Vercel (free Hobby plan), server on Render (free tier), Supabase free tier.
- Render's free tier sleeps after about 15 minutes idle and may restart at any time, which wipes in-memory rooms. Handle with a "Room ended" message and wake the server before demos.
- Keep a local fallback demo in case hosting fails.
- Environment variables are documented in `.env.example` files. Service-role keys exist only in the server's environment.

### Type Battle rollout

The Change Game client already sends the server's match ID on typing updates. Older tabs that send only a character count need a refresh. The server cannot distinguish an untagged update from a previous game's progress. It rejects the packet with an `INVALID` error and a refresh instruction, leaving the seat and accepted progress intact. Some older game screens do not display this error.

Publish the match-ID-capable client first against the Change Game server, which already includes IDs in snapshots and game events. Ask players with older tabs to refresh before playing. Allow active games to finish before replacing the server. A server restart loses in-memory rooms. When reconnecting to a still-running server, a refreshed client can reclaim its seat within the 30-second grace period and restore accepted progress.

## 3. Match flow

1. Host emits `room:create` with mode, size, and options. Every room action receives a structured acknowledgement; successful create returns the exact code and snapshot.
2. Players emit `room:join` with the entered code. The server broadcasts versioned `room:state` after every change, including timer-driven disconnect expiry and idle cleanup. The room lifecycle contract, codes, limits, transitions, and reconnect behavior are specified in [`ROOMS.md`](ROOMS.md).
3. Host emits `room:start`. The server requires at least 2 seated, connected players, moves the room to `countdown`, and sends `game:countdown` with the server start time. Repeated starts return `WRONG_STATE`. Leaving during countdown cancels it if fewer than 2 seats remain.
4. The room manager runs the selected mode through the generic `Game` interface. Type Battle sends a private seeded word stream to each player. CS Quiz broadcasts one question at a time and keeps answers server-side until a round ends.
5. At the selected duration or after a default win, the server freezes the final player snapshot and calls `award_match_results`. It waits for up to three RPC attempts (about five seconds total) before emitting `game:end`; failed saves still end the match with `xpSaved: false` and no XP totals.
6. Each remaining player may emit `room:rematch`. Results are retained per player until that player rematches, the host changes settings, or a new match starts. The host sends `room:changeGame` with `roomId`, `version`, `mode` and `timerSeconds`. Start sends the same room revision in `expected`. Only the first competing request can use a given revision. Changing settings clears retained results for everyone and leaves the room in the lobby.
   Room snapshots carry the current match ID through results and individual rematches. Game packets include that ID as their second Socket.IO argument. Progress, answers and rematch requests include it in their payloads so late messages from an earlier game can be ignored.
7. Explicit leave, kick, disconnect-grace expiry, and idle cleanup share one seat-removal function. It removes the player from the snapshot and user lookup, passes host according to [`ROOMS.md`](ROOMS.md), forfeits a mid-match leaver, and closes an empty room after clearing timers. Explicit leave evicts all sockets for that user's seat. Closed codes remain unavailable for 10 minutes.
8. The host may emit `room:kick` for another member while the room is in the lobby. The removed user receives `room:kicked`, is banned from that room until it closes, and cannot reclaim the seat. A closed room sends `room:closed` to its current sockets; an explicit leaver receives `room:left` so the client clears its local room state.

## 4. Game plug-in interface

Every mode is one file in `server/src/games/` implementing:

```ts
interface Game {
  start(players: PlayerId[], options: GameOptions): void; // seed, questions, timer
  onPlayerEvent(playerId: PlayerId, event: unknown): void; // already Zod-validated
  tick(nowMs: number): void; // ~100 ms; timers, lockouts, timeouts
  getView(playerId: PlayerId): GameView; // what this player is allowed to see
  isFinished(): boolean;
  getResults(): GameResult[]; // ranking with scores and forfeits
  forfeit(playerId: PlayerId): void; // disconnect grace expiry or explicit leave
}
```

The room manager receives a registered `Game` factory and does not import or branch on a mode implementation. Adding a mode means adding one file and registering it. `getView` is how we avoid leaking seeds, answers, or alias lists.

## 5. Socket events

Defined once in `shared/events.ts` with Zod schemas. Room actions use `{ ok: true, ... }` or `{ ok: false, code, message }`; `room:sync` returns a snapshot or `null`. Lifecycle details are specified in [`ROOMS.md`](ROOMS.md).

**Client to server**

| Event           | Purpose                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `room:create`   | Create a room (mode, size, timer)                                                                    |
| `room:join`     | Join by code                                                                                         |
| `room:leave`    | Leave the room immediately; during a match this forfeits the player and evicts the user's other tabs |
| `room:kick`     | Host removes another lobby member (`{ userId }`)                                                     |
| `room:start`    | Host starts the match                                                                                |
| `room:changeGame` | Host submits the current room ID, version, mode and timer. The server validates against the fixed capacity and broadcasts the updated lobby, dismissing retained results. |
| `room:rematch`  | Return to lobby after results                                                                        |
| `room:sync`     | Get the current snapshot after connect or reconnect                                                  |
| `game:progress` | Type Battle typing update                                                                            |
| `game:answer`   | CS Quiz or Math Duel answer                                                                          |
| `game:submit`   | Code Battle submission (Phase 4)                                                                     |

**Server to client**

| Event               | Purpose                                                                           |
| ------------------- | --------------------------------------------------------------------------------- |
| `room:state`        | Full room snapshot (players, host, mode, status, settings). Sent on every change. |
| `room:left`         | This user's seat was removed; client clears room and game state.                  |
| `room:kicked`       | The host removed this player; client clears room state and returns home.          |
| `room:closed`       | The room ended; client clears room and match state.                               |
| `game:countdown`    | Server start time for the 3-2-1                                                   |
| `game:text`         | Next chunk of the Type Battle word stream                                         |
| `game:question`     | Current CS Quiz question, tier, points, and server-clock deadline (no answer)     |
| `game:problem`      | Private Math Duel current problem and streak/freeze/deadline state (no answer)                                             |
| `game:progress`     | Everyone's progress and the current leader                                        |
| `game:round`        | CS Quiz round result (who scored, answer reveal)                                  |
| `game:answerResult` | Private wrong-answer lockout deadline                                             |
| `game:scores`       | Current CS Quiz or Math Duel points for every player                                           |
| `game:end`          | Final ranking, mode statistics, XP saved status, badges, totals, and level changes     |
| `error`             | Clear message and error code                                                      |

Rules for events:

- Send full `room:state` snapshots rather than many small patches. It is simpler and less bug-prone.
- Validate every incoming payload with Zod. Rate-limit per socket (for example, at most 20 events per second, except `game:progress` which is throttled separately).
- Identity comes from the verified token, never from the payload.

## 6. Authentication

1. Registration calls Supabase `signUp` with email and password. The account stays unverified and no LEAP profile is created yet.
2. Supabase emails a numeric code. The client calls Supabase `verifyOtp({ email, token, type: "signup" })`; Supabase validates the code and creates the session.
3. Resend calls Supabase `resend({ type: "signup", email })`. A pending registration session stores only the email in `sessionStorage`.
4. Verified users without a profile are sent to username/domain onboarding. `POST /api/profile` verifies the bearer token, fetches the auth user through the service-role client, requires `email_confirmed_at`, and calls `create_profile`.
5. Login failures use a generic credential message. A correct login for an unverified account sends a fresh signup OTP through Supabase and routes back to verification.
6. After login, the client connects with `io(SERVER_URL, { auth: { token } })`. Socket middleware verifies the token with Supabase, loads the player's profile, and attaches identity/profile details to the socket.
7. Every socket verifies the token independently. Additional tabs for the same user share their seat. If all tabs disconnect, a new authenticated socket can rebind that seat during the 30-second grace window.

## 7. Database (Supabase Postgres)

### Phase 1 tables

**account_emails** (private; migration `004_auth_accounts.sql`)

| Column             | Notes                                                          |
| ------------------ | -------------------------------------------------------------- |
| `user_id`          | Primary key and cascading reference to `profiles.id`           |
| `email_normalized` | Unique normalized email; Gmail and Googlemail aliases collapse |
| `created_at`       | Creation timestamp                                             |

RLS is enabled with no client policies and all privileges are revoked from `public`, `anon`, and `authenticated`. Only the service role's `create_profile` RPC can write this account mapping. The migration reports legacy duplicate normalized emails for manual review.

`leap_normalize_email(text)` is the SQL counterpart of the shared TypeScript normalization rule. `create_profile(user_id, username, domain, email_normalized)` is a fixed-search-path security-definer function. It verifies the auth email, validates username/domain, and inserts profile plus private email in one transaction; it returns an existing profile unchanged and raises stable username/email conflict codes. Execute is revoked from client roles and granted to `service_role` only.

**profiles**

| Column              | Notes                                           |
| ------------------- | ----------------------------------------------- |
| `id`                | uuid, primary key, references `auth.users`      |
| `username`          | text, unique, validated                         |
| `domain`            | text, required, one of the shared domain IDs    |
| `domain_changed_at` | timestamptz, nullable (null until first change) |
| `xp`                | integer, default 0                              |
| `level`             | integer, default 1                              |
| `best_wpm`          | integer, default 0                              |
| `created_at`        | timestamptz                                     |

Index on `(domain, xp desc)` and on `xp desc`.

`GET /api/leaderboard` is authenticated, validated, and rate-limited. The server reads profiles with the service-role client, selects only the fields needed for the public board, and returns the top 50 profiles with XP above 0 plus the requesting player's entry and rank. Rank uses the same XP, `created_at`, then `id` ordering as the board. The player's entry is never cached; only the top list may be cached briefly. The existing XP index supports this query, so no leaderboard migration is required.

**matches**

| Column             | Notes                                        |
| ------------------ | -------------------------------------------- |
| `id`               | uuid, primary key (also the idempotency key) |
| `mode`             | text                                         |
| `room_size`        | integer, constrained to 2, 4, or 6           |
| `duration_seconds` | integer, nullable; 30, 60, or 120            |
| `end_reason`       | completed, forfeit, or default_win           |
| `ended_at`         | timestamptz, required                        |

**match_players**

| Column       | Notes                                            |
| ------------ | ------------------------------------------------ |
| `match_id`   | references `matches`                             |
| `user_id`    | references `profiles`                            |
| `score`      | integer, nonnegative (Type Battle correct chars) |
| `wpm`        | nullable, nonnegative integer (Type Battle only) |
| `placement`  | integer, at least 1; ties may share a placement  |
| `xp_awarded` | integer, nonnegative                             |
| `forfeited`  | boolean                                          |
| `created_at` | timestamptz, defaults to now()                   |

Primary key `(match_id, user_id)`, so a result can never be inserted twice.
Index `(user_id, created_at)` supports the per-player daily bonus cap.

### Later tables

`user_badges` stores a user's earned badge IDs and timestamps. RLS permits authenticated users to select only their own rows and has no client write policy. `leap_user_badge_stats(user_id)` derives win counts by mode and best WPM from saved match rows; only `service_role` can execute it. After a successful `award_match_results` call, the server evaluates stats and inserts eligible badges with conflict-safe writes. `GET /api/badges/me` returns only the authenticated user's earned badges and stats. Successful `game:end` player results include `newBadges`, containing only newly inserted IDs; failed XP saves include empty arrays.

- `friendships` (Phase 3): `user_id`, `friend_id`, `status` (pending / accepted), `created_at`
- `badges` and `user_badges` (Phase 3)

### Row Level Security

- Enable RLS on every table.
- Any logged-in user can **read** `profiles` fields needed for leaderboards (username, domain, xp, level).
- **No client writes** to `profiles`, `matches`, or `match_players`. Not even their own row.
- Domain selection and changes go through the Node server, which enforces the 30-day rule using the service-role key.
- The service-role key is used only on the server.

### Writing results

After a match ends, the server calls the service-role-only `award_match_results(payload jsonb)` function. The function inserts `matches` with `ON CONFLICT (id) DO NOTHING`; a duplicate returns the saved XP award and current profile totals without applying XP again. In one transaction it locks profile rows in ascending user ID order, counts each player's saved matches since midnight UTC, chooses the supplied `xpWithBonus` or `xpWithoutBonus`, inserts `match_players`, and updates profile XP, level, and best WPM. Any error rolls back the whole award. RLS lets authenticated users select matches and only their own `match_players` rows; clients cannot write either table. `leap_level_from_xp` uses rounded `30 * power(level - 1, 2.5)` thresholds with a 1000-level search limit.

## 8. Where state lives

| Kept in server memory                      | Saved to the database          |
| ------------------------------------------ | ------------------------------ |
| Live rooms, lobby, timers                  | Accounts and profiles          |
| Seeds, answers, alias lists, current round | Final match results            |
| In-progress scores and progress            | XP and level                   |
| Lockouts and freezes                       | Friendships and badges (later) |

## 9. Client structure

- Pages: Login, Domain onboarding, Home, Lobby, Game, Results, Leaderboard, Profile. The authenticated Leaderboard page shows the global top 50, highlights the current player, and pins their entry below the list when outside the top 50. Home shows the current player's rank using the same API.
- One shared socket hook that connects after login and exposes the latest `room:state`.
- A pure versioned RoomStore holds room state; one RoomGate derives navigation. Create and Join never restore a remembered room code.
- The Game page renders a mode-specific component: `TypeBattleView`, `CsQuizView`, or `MathDuelView` (later `CodeBattleView`). All active modes reuse `Results.tsx`.
- Math Duel uses two opposing score displays without progress bars. Its styles are isolated in `MathDuelView.css`.
- Desktop-first layout.

## 10. Testing

- Vitest unit tests for: XP calculation, level formula, answer normalization and alias matching, Type Battle scoring and speed cap, tie-breaking.
- Manual test for every slice: two browser tabs, two accounts.
- `RoomManager.stress.test.ts` runs 300 seeded sequences of 200 room actions and checks room, player, socket, and host invariants after every action.
- `socketServer.integration.test.ts` uses real Socket.IO clients against an ephemeral local server for capacities 2, 4, and 6, plus leave, reconnect expiry, and idle-close broadcasts.
- Hand-test with three accounts: create a room as A, join as B and C, leave as A, verify B is host and A is absent, then have A create a different room and join the original room again.

## 11. Math Duel integration

- `MathDuelGame` implements the existing Game interface and is registered in `server/src/index.ts`. RoomManager has no Math Duel branch; room settings are validated with the shared `roomCreateSchema`.
- `game:problem` is private to a player (all their authenticated tabs). It includes matchId, problemId, attemptToken, problemNumber, text, streak, multiplier, lockedUntil, availableAt, endsAt, and serverNow. The explicit serializer never includes internal answers or the seed. Initial problems are delivered only after the countdown.
- `game:answer` uses the shared Math Duel Zod schema in Math rooms: matchId, problemId, attemptToken, text. CS Quiz retains its existing schema and mechanics. Existing per-socket limits still apply. Accepted attempts rotate the token, so duplicate wrong answers cannot restart freezes and old answers cannot affect a new problem.
- `game:mathResult` privately reports matchId, problemId, correct and pointsAwarded, followed by the updated `game:problem`. `game:scores` broadcasts points and correctAnswers for both players. Neither event reveals an answer.
- `getView` restores the private current problem/state plus scores. It returns countdown data only before gameplay. SocketProvider stores this alongside existing game state and clears it on lobby/leave/close. RoomGate remains the only navigation authority.
- `game:end` optionally includes `mathStats` (problemsSolved, incorrectAnswers, accuracy, bestStreak). The existing room results retention handles refreshes and per-player rematches. MatchSaveService persists mode=math-duel, score=points, the selected duration and wpm=null using the existing idempotent RPC and unchanged XP formula. No schema change is needed; detailed math statistics live in room results only.
- `loadBadgeStats` keeps the existing stats RPC for typing/quiz and adds an exact server-side count from saved Math Duel first-place, non-forfeited, completed match rows. The save service already requires two real participants. The same helper powers badge awards and profile progress; no new database counters or functions are introduced.
- Tests cover 1,000 generated problems per band, independent sequence progression, exact division and precedence, scoring thresholds, freeze/replay/timing guards, ranking, persistence/XP, badge thresholds, private payloads, room lifecycle, real Socket.IO reconnection, and rendered input/countdown behavior.
