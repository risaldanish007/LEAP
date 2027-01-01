# GAME_RULES.md

All game rules and constants for LEAP. Constants belong in `shared/constants.ts` and are used by both client and server. Items marked **(proposed)** are sensible defaults the owner has not explicitly confirmed. Ask before changing any rule.

Build phases are in `AGENTS.md`. Phase 1 builds Type Battle first, then CS Quiz. The other modes are documented here so the design stays consistent.

## 1. Rooms

Room lifecycle rules, events, limits, edge cases, and client behavior live in [`ROOMS.md`](ROOMS.md). That file is the source of truth. This document covers game rules only; room changes must not alter scoring or XP rules below.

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
- **Wrong answer:** that player is locked out for **2 seconds** on that question. No point penalty.
- **Round timeout:** **20 seconds**. Then the answer is revealed and nobody scores.
- **Points:** easy 1, medium 2, hard 3.
- **Match ends** when someone reaches **10 points**, or after **25 questions**. If first place is tied at the cap, play up to three sudden-death rounds using random hard questions. The first correct answer in a sudden-death round wins. If no round breaks the tie, the player who reached their tied score first ranks higher.
- Never repeat a question within a match.
- Never send the answer or alias list to clients, only the question.
- Question bank: 100 to 150 questions with `id`, `text`, `difficulty`, `answers[]`. A human must review them.

## 4. Math Duel (active by owner request)

- Strictly **1v1**. Create Room fixes capacity at two; the shared Zod schema and server enforce it.
- Host picks **30, 60, or 120 seconds**. The server controls countdown, deadline, scores and ranking.
- Both players get the same deterministic sequence from one private seed and progress independently. The server sends only each player's current problem; it never sends a seed or answer.
- Problem generation uses a zero-based index internally, with these displayed problem numbers:

| Problem number | Difficulty |
| --- | --- |
| 1-5 | Single-digit addition/subtraction |
| 6-10 | Multiplication, factors 2-10 |
| 11-15 | Two-digit addition/subtraction |
| 16-20 | Two-digit multiplication by one digit, or exact division |
| 21+ | Mixed arithmetic including multi-step problems |

- Operators are ASCII: `+`, `-`, `x`, `/`. Answers are non-negative whole numbers. Division is exact; multiplication/division precede addition/subtraction.
- **Correct answer:** base **10 points**, multiplied using the streak **before** this answer: 0-2 = 1x, 3-5 = 1.5x, 6+ = 2x. Increase streak, broadcast scores, and privately deliver the next problem.
- **Wrong answer:** reset streak, freeze submissions for **1000 ms**, retain the same problem, and deduct no points. The UI shows a small freeze indicator.
- Answers are trimmed, digits only, at most **12 characters** after trimming. Invalid payloads produce the existing error event. Frozen, stale, duplicate, pre-start, expired, or too-fast answers are ignored. Earliest accepted answer is **250 ms** after that problem was first delivered.
- Each accepted attempt rotates an opaque token, including wrong attempts. Submissions also identify the match and problem, preventing replay after a freeze, advance or rematch.
- Highest score wins; ties use first time reaching that score, then server processing order within the same millisecond. Players who never score retain the existing join-order fallback. Forfeits rank last.
- Track problems solved, incorrect answers, accuracy (correct / accepted attempts, zero if none, rounded to one decimal), and best streak. These are included in results retained by the room. Persist points, mode, selected duration and null WPM through the existing match RPC; Math Duel never updates Best WPM. Detailed Math Duel statistics are not stored in the database.
- Display opposing names and scores without progress bars. Center the server-synchronized 3-2-1 over a blurred arena; do not show START. Reconnecting to play restores the current problem, both scores, streak/multiplier, deadline and freeze without another countdown.
- Existing XP formulas and room lifecycle rules are unchanged. The six Math Duel win badges in `BADGES.md` are active.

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

Username uniqueness is case-insensitive. Reserved names include `admin`, `administrator`, `support`, `leap`, `moderator`, `system`, `root`, `null`, `undefined`, `owner`, `staff`, `help`, `security`, `api`, and `official`. The profile endpoint and `create_profile` enforce the same reserved-name and obvious-profanity checks.
