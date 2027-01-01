# BADGES.md

The final badge set for LEAP: 36 badges. This file replaces the badge list in `GAME_RULES.md`. Badge definitions live in code at `shared/badges.ts` (id, name, mode, requirement type, threshold, image filename), used by both client and server.

Images are in `client/public/LEAP_ASSETS/badges/`. The badge `id` is the filename without `.png`.

## Rules

- **Only the server awards badges**, after match results are saved. Badge writes are best effort and never change XP save status.
- A badge can be earned once per user. `user_badges` has a primary key on `(user_id, badge_id)`.
- **A win** = finishing 1st in a match with at least 2 real players. Winning by default (everyone else left) does not count. Forfeited matches count for nothing.
- **A WPM badge** needs a completed, non-forfeited Type Battle with at least 2 players. The badge is earned when the player's WPM in a single match reaches the threshold (best WPM).
- **A solve** (Code Battle) = passing all tests in a match. Solves are **total solves**, so solving the same problem again counts again. Solving after another player has already won still counts if all tests pass. Multiple full passes of one problem in one match count once.
- Win and solve counts come from saved match data. Best WPM comes from saved Type Battle rows. No separate counters.
- Locked badges are shown greyed out with the requirement underneath.
- After a match, newly earned badges are sent in `game:end` so the results screen can show "New badge unlocked!".
- Win badges can be farmed by friends losing on purpose. This is accepted, since badges do not affect rankings.

## Type Battle (12)

| Name          | Requirement | id                  |
| ------------- | ----------- | ------------------- |
| Warm Up       | 20 WPM      | `badge_speed_20`    |
| Quick Fingers | 30 WPM      | `badge_speed_30`    |
| Speedster     | 40 WPM      | `badge_speed_40`    |
| Speed Demon   | 50 WPM      | `badge_speed_50`    |
| Lightning     | 70 WPM      | `badge_speed_70`    |
| Sonic Typist  | 100 WPM     | `badge_speed_100`   |
| First Victory | 1 win       | `badge_victory_01`  |
| Challenger    | 5 wins      | `badge_victory_05`  |
| Contender     | 10 wins     | `badge_victory_10`  |
| Champion      | 25 wins     | `badge_victory_25`  |
| Dominator     | 50 wins     | `badge_victory_50`  |
| Legend        | 100 wins    | `badge_victory_100` |

## Math Duel (6)

| Name            | Requirement | id                    |
| --------------- | ----------- | --------------------- |
| Number Rookie   | 1 win       | `badge_math_wins_01`  |
| Quick Mind      | 5 wins      | `badge_math_wins_05`  |
| Calculator Pro  | 10 wins     | `badge_math_wins_10`  |
| Equation Master | 25 wins     | `badge_math_wins_25`  |
| Quantum Thinker | 50 wins     | `badge_math_wins_50`  |
| Absolute Legend | 100 wins    | `badge_math_wins_100` |

## CS Quiz (6)

| Name             | Requirement | id                    |
| ---------------- | ----------- | --------------------- |
| Curious Mind     | 1 win       | `badge_quiz_wins_01`  |
| Knowledge Seeker | 5 wins      | `badge_quiz_wins_05`  |
| Sharp Thinker    | 10 wins     | `badge_quiz_wins_10`  |
| Wise Scholar     | 25 wins     | `badge_quiz_wins_25`  |
| Mastermind       | 50 wins     | `badge_quiz_wins_50`  |
| Grand Sage       | 100 wins    | `badge_quiz_wins_100` |

## Code Battle (12)

Total solves:

| Name           | Requirement | id                            |
| -------------- | ----------- | ----------------------------- |
| First Commit   | 1 solve     | `badge_leetcode_problems_01`  |
| Bug Hunter     | 5 solves    | `badge_leetcode_problems_05`  |
| Logic Builder  | 10 solves   | `badge_leetcode_problems_10`  |
| Algorithmist   | 25 solves   | `badge_leetcode_problems_25`  |
| Data Architect | 50 solves   | `badge_leetcode_problems_50`  |
| Code Legend    | 100 solves  | `badge_leetcode_problems_100` |

Difficulty mastery (total solves of problems at that difficulty):

| Name            | Requirement      | id                         |
| --------------- | ---------------- | -------------------------- |
| Easy Starter    | 10 easy solves   | `badge_leetcode_easy_10`   |
| Easy Master     | 50 easy solves   | `badge_leetcode_easy_50`   |
| Medium Solver   | 10 medium solves | `badge_leetcode_medium_10` |
| Medium Master   | 50 medium solves | `badge_leetcode_medium_50` |
| Hard Challenger | 5 hard solves    | `badge_leetcode_hard_05`   |
| Hard Master     | 25 hard solves   | `badge_leetcode_hard_25`   |

Note: the Code Battle problem bank must include at least a few `hard` problems, or the Hard badges can never be earned.

## Phases

- **Current slice:** award Type Battle, CS Quiz and all six Math Duel win badges. Code Battle remains Coming soon.
- Math Duel progress is the server-side exact count of saved, completed, non-forfeited first-place Math Duel rows. Default wins do not count. Existing match saving requires at least two real participants. The profile displays all six thresholds against this count; only earned badges can be featured.
- No database migration is required: the server combines the existing typing/quiz stats RPC with a Math Duel query against existing match tables. Badge writes remain conflict-safe and occur only after a successful XP save.

## Open items (owner decision)

- Titles stay as they are, including the existing name overlaps.
- The older badge ideas (Streak Master, Buzzer Beater, First Blood, Podium Regular, Domain Champion) are dropped.
