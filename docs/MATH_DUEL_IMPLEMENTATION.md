# Math Duel implementation

Math Duel is enabled as a server-authoritative 1v1 mode. The explicit implementation request supersedes the older phase restriction and progress-bar design. Existing Type Battle/CS Quiz mechanics, authentication, XP formulas and room lifecycle remain unchanged.

## Decisions

- The shared room schema requires exactly two seats and a 30/60/120-second timer. RoomManager delegates validation to that schema rather than adding a Math Duel branch.
- The server creates a private deterministic sequence. Each player receives only their current problem and progresses independently. Answers use ASCII digits; operations use standard precedence and exact division.
- Scoring uses the pre-answer streak: 10 points for streak 0-2, 15 for 3-5, 20 for 6+. Wrong answers reset the streak and freeze submission for one second without changing the problem or score.
- Match ID, problem ID and a rotating attempt token prevent duplicate or delayed submissions from affecting later state. Tokens rotate on wrong answers too. The server also enforces the 250 ms delivery minimum and match deadline.
- Reconnection restores current problem, both scores, streak/multiplier, deadline and active freeze. An ongoing match does not emit another countdown.
- Math Duel has its own component and CSS. Results were extracted into a shared component without changing the existing modes' result behavior. RoomGate and existing acknowledged leave/rematch helpers still control navigation.
- Existing match persistence stores `math-duel`, points, selected duration and null WPM. XP still uses the same idempotent database RPC. Detailed math statistics are available in room results, including reconnects while the room retains them; they are not added to the database schema.
- All six Math Duel win badges are active. A server query counts completed, non-forfeited first-place Math Duel rows. MatchSaveService already requires at least two real participants. The existing typing/quiz stats RPC and conflict-safe badge writes are reused. No database migration or new dependency was added.

## Files changed for this task

Existing unrelated working-tree changes were preserved. The following list describes this task's changes, rather than every file currently reported by Git.

| Area | Files |
| --- | --- |
| Shared rules and contracts | `shared/src/constants.ts`, `shared/src/events.ts`, `shared/src/badges.ts` |
| Game and registration | `server/src/games/mathDuel.ts` (new), `server/src/games/Game.ts`, `server/src/index.ts` |
| Room/socket integration | `server/src/rooms/RoomManager.ts`, `server/src/rooms/socketServer.ts` |
| Badge statistics | `server/src/lib/badgeStats.ts` (new), `server/src/routes/badges.ts` |
| Arena and results | `client/src/pages/MathDuelView.tsx`, `client/src/pages/MathDuelView.css`, `client/src/pages/Results.tsx` (all new), `client/src/pages/GamePage.tsx`, `client/src/socket/SocketProvider.tsx` |
| Entry, configuration and profile | `client/src/pages/HomePage.tsx`, `client/src/pages/CreateRoomPage.tsx`, `client/src/pages/LobbyPage.tsx`, `client/src/pages/ProfilePage.tsx`, `client/src/components/MathDuelCard.tsx` |
| New tests | `server/src/games/mathDuel.test.ts`, `server/src/rooms/mathDuel.integration.test.ts`, `server/src/lib/badgeStats.test.ts`, `client/src/pages/MathDuelView.test.tsx` |
| Extended tests | `shared/src/badges.test.ts`, `server/src/games/saveMatch.test.ts`, `server/src/rooms/socketServer.integration.test.ts`, `server/src/rooms/RoomManager.specific.test.ts`, `client/src/roomNavigation.integration.test.tsx` |
| Documentation | `docs/GAME_RULES.md`, `docs/ARCHITECTURE.md`, `docs/ROOMS.md`, `docs/BADGES.md`, this report |
| Formatting only | `client/public/LEAP_ASSETS/loader/leaploaderv1.json`: existing asset needed formatting for the repository lint check; parsed JSON was verified unchanged |

## Verification

- `npm run typecheck`: passed.
- `npm run lint`: passed, including encoding, 121 room-spec cases, 54 auth-spec cases, ESLint and Prettier checks.
- `npm run test`: 407 tests passed across 32 files, including existing typing, quiz, authentication and room lifecycle tests.
- `npm run build`: passed. Existing React Router/Lottie directive/eval and large-bundle warnings remain.

New coverage includes 1,000 generated problems in each of five difficulty bands (5,000 total), independently evaluated arithmetic, exact division, multiplier boundaries, wrong-answer freezes, minimum answer timing, duplicate/stale attempts, expiration, ranking, room size validation, reconnection, grace expiry, explicit leave, rematch, XP/persistence, badge thresholds, private payloads, real Socket.IO gameplay, input focus and countdown rendering.

Tests use fake persistence and HTTP responses for Supabase checks. A deployed two-account match and live Supabase writes still need manual verification. No deployment, commit or push was performed.

## Run locally

From `D:\bridgeon\hackthon\LEAP`:

```powershell
npm.cmd run dev
```

The `.cmd` spelling works around this computer's PowerShell script-execution restriction. In shells without that restriction, use `npm run dev`. Existing `.env` configuration is unchanged. The default client address is `http://localhost:5173`.

To repeat checks:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

## Manual test with two accounts

1. Use two separate browser profiles, or a normal window and an incognito window, so each account keeps its own Supabase session.
2. Account A selects Math Duel on Home. Verify the mode is preselected, two players are selected, all player-count buttons are disabled, and 30/60/120 seconds remain selectable.
3. Create a 30-second room. Account B joins using the code. Verify Math Duel is the lobby mode and a third player cannot join.
4. Start. Both accounts should see the centered 3-2-1 over a blurred arena, then the same first problem with focused answer inputs and no START flash.
5. Answer several problems using Enter. Verify independent advancement and live scores on both windows. The first three correct answers award 10 each; the next three award 15 each; subsequent answers award 20 each while the streak continues.
6. Submit a wrong answer. Verify the small one-second freeze indicator, unchanged problem/score and reset streak. Continue typing after the freeze without clicking the input. Clicking Leave match intentionally should not cause focus to be stolen back.
7. Refresh or briefly disconnect B during play. Verify its problem, scores, streak and remaining time resume without a new countdown; an unexpired freeze remains active. The original host returning after disconnect remains a normal member if host ownership transferred.
8. Let the timer expire. Verify points, solved/incorrect counts, accuracy, best streak, XP and newly earned badges in Results. Check profile XP and confirm Best WPM is unchanged. A first normal Math Duel win should unlock Number Rookie and advance the six math badge indicators.
9. Use Back to lobby separately on each account, start a rematch, and verify scores/streaks reset. Repeat with 60 and 120 seconds.
10. In another match, leave as one player or stay disconnected beyond 30 seconds (use a 60/120-second match). Verify the survivor wins by default, each player receives the existing flat 20 XP, and this default win does not advance Math Duel win badges. Leave afterward and verify creating/joining another room still works.
