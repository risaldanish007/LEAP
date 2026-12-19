# GAME_RULES.md

All game rules and constants for LEAP. Constants belong in `shared/constants.ts` and are used by both client and server. Items marked **(proposed)** are sensible defaults the owner has not explicitly confirmed. Ask before changing any rule.

Build phases are in `AGENTS.md`. Phase 1 builds Type Battle first, then CS Quiz. The other modes are documented here so the design stays consistent.

## 1. Rooms

- Room sizes: `2` (1v1), `4`, `6`. Free-for-all.
- The host creates a room, picks the mode, size, and timer, and shares a **6-character invite code**.
- Code alphabet excludes confusing characters (no `0/O`, `1/I/L`). Codes must be unique among live rooms and stay unavailable for 10 minutes after a room closes.
- Friends-only by invite code. No random matchmaking.
- A user can be in only one room at a time.
- **Start rules:** the host can start with fewer players than the room size, but never fewer than 2. Every seated player must be connected. Repeated start requests during countdown, play, or results do not restart a match.
- **No late joining** once a match has started. Joining a full or started room shows a clear error.
- **Rematch:** after results, the first seated player's request returns the room to the lobby. Requests are tracked per player and are idempotent. The next match keeps the players who remain seated at that point.
- `room:create` and `room:join` reject a user who is still seated with `You are already in a room. Leave it first.` They never silently resume or return an existing room.
- Multiple live sockets for one account share one player seat. Losing one tab does not mark the seat disconnected while another tab remains connected.

### Room state machine

`lobby -> countdown -> playing -> results -> lobby`

### Edge cases

| Situation                       | Rule                                                                                                                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2-, 4-, or 6-player room        | Capacity is exactly the selected size. A lobby can start with any connected group of at least 2; unused seats do not block start.                                                               |
| Host explicitly leaves          | Remove the host from the live player list and user-to-room lookup. Pass host to the oldest connected remaining player, or oldest remaining player if none are connected. Close only when empty. |
| Host loses its last connection  | Pass host immediately to the oldest connected remaining player. Hold the old host's seat for the 30-second reconnect window, then remove and forfeit it if it does not return.                  |
| Non-host explicitly leaves      | Remove that player from the live list and lookup immediately; the slot reopens and the room code stays active.                                                                                  |
| Explicit leave during countdown | If fewer than 2 remain, cancel the countdown and return the remaining seats to the lobby. Otherwise the leaver forfeits and the match continues.                                                |
| Explicit leave during a match   | Remove the player from live room snapshots immediately and record them as a forfeit in final match results. Other players continue.                                                             |
| Host kicks a player             | Only the host may kick another player while the room is in the lobby. Use the same seat removal behavior as leave; the removed player cannot rejoin until that room closes.                     |
| Idle lobby                      | Closes after 15 minutes without room activity and clears all room timers and user lookups.                                                                                                      |
| Player disconnects              | Hold their seat for 30 seconds and mark it reconnecting. Any authenticated socket for that same user can resume it. Expiry removes the seat and forfeits them if a match is underway.           |
| Multiple tabs                   | A seat is connected while at least one socket for that account remains live. An explicit leave removes that account's seat and evicts every tab from the room.                                  |
| Rematch                         | The first rematch request opens the lobby; each remaining player may request once. Repeated requests have no extra effect.                                                                      |
| Room code reuse                 | A closed room code cannot be assigned to a new room for 10 minutes.                                                                                                                             |
| Forfeit                         | Ranked last, participation XP only, no placement bonus.                                                                                                                                         |
| Only one player left in a match | Remaining player wins by default, with **no** XP bonus (anti-farming).                                                                                                                          |
| 2-player match and one forfeits | Match ends immediately.                                                                                                                                                                         |
| Server restarts, room gone      | Client shows "Room ended".                                                                                                                                                                      |

### Time sync

The server sends "game starts at server time T". Clients measure their clock offset and run the 3-2-1 countdown to the same moment. Countdown length: 3 seconds.

## 2. Type Battle (Phase 1)

- Host picks duration: **30, 60, or 120 seconds**. The server owns the clock.
- Everyone types the **same word stream**, generated on the server from a private seed and sent to clients in chunks. Players can't see far ahead.
- **Strict mode:** you cannot move past a wrong character. Progress = correct characters.
- Clients send progress at most every ~150 ms. The server relays progress for everyone, plus who is leading.
- **Live bar:** each player's bar is relative to the current leader. The leader is near full, others sit proportionally behind.
- **Anti-cheat:** server rejects progress faster than **25 characters/second** and rejects claims beyond the text it has sent.
- **Ranking:** most correct characters when time ends. Display as WPM = (correct characters / 5) per minute. Ties go to whoever reached the tied count first.

## 3. CS Quiz (Phase 1, second mode)

Krillion-style buzzer, but with common IT general knowledge instead of rare answers.

- Everyone sees the **same question** at the same time. Questions 1–8 are easy, 9–17 are medium, and 18–25 are hard. A question is selected randomly from active questions in its tier.
- Answers are **typed**. The server matches against an alias list per question after normalizing (lowercase, trim, collapse spaces, strip punctuation). Example: `RAM`, `random access memory`.
- **First correct answer wins the point.** The round locks immediately for everyone. Node processes events one at a time, so the first processed wins.
- **Wrong answer:** that player is locked out for **3 seconds** on that question. No point penalty.
- **Round timeout:** **20 seconds**. Then the answer is revealed and nobody scores.
- **Points:** easy 1, medium 2, hard 3.
- **Match ends** when someone reaches **10 points**, or after **25 questions**. If first place is tied at the cap, play up to three sudden-death rounds using random hard questions. The first correct answer in a sudden-death round wins. If no round breaks the tie, the player who reached their tied score first ranks higher.
- Never repeat a question within a match.
- Never send the answer or alias list to clients, only the question.
- Question bank: 100 to 150 questions with `id`, `text`, `difficulty`, `answers[]`. A human must review them.

## 4. Math Duel (Phase 2)

- Host picks duration: **30, 60, or 120 seconds**.
- Everyone gets the **same problem sequence** from one private seed. Each player moves through it at their own pace.
- Difficulty ramps by **problem number**, not by performance: single-digit add/subtract, then multiplication, then two-digit operations, then mixed or multi-step.
- Server sends **one problem at a time** and never the seed.
- **Wrong answer:** 1-second freeze and the streak resets. No point deduction.
- **Streak multiplier (proposed):** streak 0 to 2 = x1, 3 to 5 = x1.5, 6 or more = x2.
- Base points per correct answer: 10 **(proposed)**, multiplied by the streak multiplier.
- Ranking: highest score at time end. Ties go to whoever reached the score first.
- Reuses the live leader bar from Type Battle.

## 5. Code Battle (Phase 4)

- Everyone gets the **same problem** from our own set of 8 to 10 classic problems (statement, starter code, hidden tests). No scraping of LeetCode.
- Code runs on **Judge0**. Hidden tests stay on the server.
- Host picks time limit: **10, 15, or 20 minutes**.
- Multiple submissions allowed, best one counts. Cooldown: one submission per **10 seconds** per player.
- **First player to pass all tests wins.** A **30-second grace period** (proposed) lets others improve. Solve order is by submission received time, not by Judge0 result time.
- Everyone else is ranked by tests passed.
- **If nobody solves it:** rank by tests passed, then an AI tiebreaker (Groq, with Gemini or OpenRouter as fallback). The AI returns strict JSON `{score: 0-100, reason: string}`, validated by the server. The AI only breaks ties or ranks when nobody passes any tests. It never overrides test results. Submissions are sent to the AI as delimited data with instructions to ignore any commands inside the code. If the AI fails, submission time decides.
- Podium (top 3) shown in 4 and 6 player rooms. In 1v1: winner or draw.
- **Point pool example (proposed):** 100 points. With a solver: solver 50, the rest split by rank. No solver: 40 / 25 / 15 for the podium, remaining 20 shared.

## 6. XP and levels

Match points decide placement inside a game. **XP** is account-wide and comes from placement, so it is comparable across modes.

```
xpWithBonus = round((participation + placement_bonus) x duration_mult x size_mult)
xpWithoutBonus = round(participation x duration_mult x size_mult)
```

| Component                         | Value                                            |
| --------------------------------- | ------------------------------------------------ |
| Participation (finishing a match) | +20                                              |
| Placement bonus                   | 1st +50, 2nd +30, 3rd +15                        |
| 1v1 match                         | Winner gets a +40 placement bonus; loser gets +0 |
| Duration multiplier (timed modes) | 30s x1.0, 60s x1.2, 120s x1.5                    |
| Room size multiplier              | 2 players x1.0, 4 x1.2, 6 x1.4                   |
| Flat XP                           | 20 for a forfeit or a win by default             |

- Calculate both XP amounts and round only once, at the end of each formula.
- **Forfeit:** 20 flat XP without placement bonus or multipliers.
- **Win by default** (only one player remains): 20 flat XP without placement bonus or multipliers.
- If multiple players forfeit while at least two remain, the match continues normally; only forfeiting players get flat XP.
- **Daily cap:** the database counts a user's saved match rows since midnight UTC before inserting the current match. The first **10 matches per UTC day** can use `xpWithBonus`; later matches use `xpWithoutBonus`.
- XP is written once per match, keyed by match ID.
- `xpForLevel(L) = round(30 x (L - 1)^2.5)`. Level 1 requires 0 XP; the level is the highest rounded threshold reached, searching through level 1000.

| Level | Total XP required |
| ----: | ----------------: |
|     1 |                 0 |
|     2 |                30 |
|     3 |               170 |
|     4 |               468 |
|     5 |               960 |
|     6 |             1,677 |
|     7 |             2,645 |
|     8 |             3,889 |
|     9 |             5,431 |
|    10 |             7,290 |
|    15 |            22,001 |

## 7. Titles and badges

**Titles** (shown next to the name), unlocked by level: Rookie (1), Challenger (5), Veteran (10), Legend (15).

**Badges** (Phase 3): First Win, Speed Demon (60+ WPM), Streak Master (10-answer math streak), Buzzer Beater (first correct answer in a CS Quiz round), First Blood (first full solve in Code Battle), Podium Regular (3 podiums), Domain Champion (top XP in a domain).

No currency, shop, or cosmetics. Avatar frames are a stretch goal.

## 8. Domains

Required at signup (no skip). Stored as a fixed ID, displayed with a friendly name and a one-line description in the picker.

| ID              | Name            |
| --------------- | --------------- |
| `python-dev`    | Python Dev      |
| `mern`          | MERN            |
| `dotnet`        | .NET            |
| `data-science`  | Data Science    |
| `data-analyst`  | Data Analyst    |
| `testing`       | Testing         |
| `flutter`       | Flutter         |
| `ui-ux`         | UI/UX           |
| `react-angular` | React / Angular |

- Editable from the profile, **once every 30 days**. The first change after signup is free. The profile shows the next date a change is allowed.
- XP stays with the player when they switch.
- Domain has no effect on gameplay. It is identity and leaderboard only.
- Domain changes go through the server, which enforces the 30-day rule.

## 9. Leaderboards (all ranked by XP)

| Board   | Phase | Shows                                                                |
| ------- | ----- | -------------------------------------------------------------------- |
| Global  | 1     | Top 50 players with XP above 0, plus the player's own rank and entry |
| Domain  | 2     | Players in the chosen domain (dropdown to view others)               |
| Friends | 3     | You and your accepted friends                                        |

Per-mode and weekly boards are stretch goals.

The global board sorts by XP descending, then profile creation time ascending, then profile ID ascending for a stable order. A player with 0 XP is not ranked; their own entry has a null rank until they earn XP. The board exposes only username, domain, level, title, XP, and rank.

## 10. Friends (Phase 3)

- Search by username, send a request, the other player accepts or declines. Mutual only.
- Cap of about 100 friends. Rate-limit requests and search.
- "Add friend" button next to opponents on the results screen.

## 11. Usernames

Unique, 3 to 16 characters, letters, numbers, and underscore only, screened for obvious profanity. Usernames appear on public leaderboards.
