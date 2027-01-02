# Type Battle result review

This is a review plan. No production data has been queried or changed. Get the owner's approval for specific rows and proposed values before making any corrections.

## What can be affected

- A stale display alone cannot write results. If the server accepted an old count, it used that count for both score and ranking. `server/src/games/typeBattle.ts` computes WPM from accepted characters and the configured match duration, rounded to one decimal. `server/src/games/saveMatch.ts` rounds again to an integer for storage.
- In migration 010, `award_match_results` stores the supplied score and WPM in `match_players`. It raises `profiles.best_wpm` to the greatest non-null WPM seen, including forfeits and default wins. Later ordinary saves cannot lower it. The Type Battle leaderboard uses completed, non-forfeited results.
- Migration 008 derives speed badge eligibility from the maximum saved Type Battle WPM excluding forfeited players and default wins. A later badge check can still pick up an older bad result. Earned badges are stored separately. They do not automatically disappear after a correction.
- WPM has no direct XP value. An incorrect score can change placements, win badges and placement bonuses for multiple players. A WPM-only correction leaves XP and placements alone.

## Read-only triage

Start with the approximate UTC time, players and duration of the reported games. Compare both matches, including all opponents. The sample below uses the past seven days. Adjust the interval for the incident. Use a read-only copy with visibility into all participants. The query assumes migration 010 is present.

```sql
with typing as (
  select m.id as match_id, mp.user_id, m.started_at, m.ended_at,
         m.duration_seconds, m.end_reason, mp.forfeited, mp.score, mp.wpm,
         round(round(mp.score * 12.0 / nullif(m.duration_seconds, 0), 1)) as expected_wpm,
         mp.placement, mp.xp_awarded, p.best_wpm,
         lag(mp.score) over (partition by mp.user_id order by m.ended_at, m.id) as prior_score
  from public.matches m
  join public.match_players mp on mp.match_id = m.id
  join public.profiles p on p.id = mp.user_id
  where m.mode = 'type-battle'
    and m.ended_at >= now() - interval '7 days'
)
select *,
       wpm is distinct from expected_wpm as formula_mismatch,
       score > duration_seconds * 25 + 5 as above_server_allowance
from typing
order by ended_at desc, match_id, placement;
```

The allowance reflects the existing server speed check and its five-character tolerance. Compare the configured duration with the timestamps for completed games. Final ticks can be late, and older rows may lack a start time. A high speed, repeated score or timing discrepancy is only a lead. Even a perfectly consistent score and WPM can include an old count. The database has no room ID on matches, character history or tie timestamps. Use independent evidence such as a recording or existing event traces. Leave ambiguous results unchanged.

## Correction after approval

1. Record the affected match and user IDs, evidence, original values and proposed changes. Back up the full matches, player rows, profiles, earned badges and featured badge selections. Rehearse the repair and rollback on a copy.
2. For a trustworthy score, recompute integer WPM using the query formula. If the score itself is wrong, require evidence of the correct count and any tie order. Review all participants' placements and win totals. Avoid guessing by subtracting the previous game's score.
3. If placement changes, reproduce the original XP rules in `shared/src/progression.ts`. Include room size, duration, default wins, forfeits and each player's first ten saved matches per UTC day across all modes, using original save order. Apply only verified XP differences and recalculate levels. Keep the original match IDs and rows. Replaying the award RPC for the same match returns the saved values.
4. In one transaction, lock affected profiles in user ID order and the target result rows. Recheck the approved original values and row counts. Abort on drift. Apply the approved changes and recompute each affected profile's best from its entire valid history, respecting the profile rule above. Check for any legitimate historical best missing from available history before lowering it.
5. Compare `leap_user_badge_stats` and the shared badge thresholds with `user_badges` and `profiles.featured_badges`. Keep badges supported by other matches. Include any additions, removals or featured-list changes in the explicit approval. Verify results, levels, both leaderboard views and badges before committing. Roll back on any unexpected difference and retain the audit record.
