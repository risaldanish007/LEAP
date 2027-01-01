-- Run after migration 010 in a disposable database with at least 16 profiles
-- that have no existing match rows. Fixture writes are rolled back.
begin;

do $$
declare
  player_ids uuid[];
  match_type_completed uuid := gen_random_uuid();
  match_type_early uuid := gen_random_uuid();
  match_quiz_completed uuid := gen_random_uuid();
  match_quiz_early uuid := gen_random_uuid();
  match_quiz_forfeited uuid := gen_random_uuid();
  match_math_early uuid := gen_random_uuid();
  board jsonb;
  player_one_rank integer;
  player_two_rank integer;
  player_three_rank integer;
  expected_first_tied_player uuid;
  invalid_window_rejected boolean := false;
begin
  select array_agg(id order by id)
    into player_ids
    from (select id from public.profiles where xp > 0 order by id limit 16) p;

  if coalesce(array_length(player_ids, 1), 0) < 16 then
    raise exception 'Verification requires 16 disposable profile rows';
  end if;

  insert into public.matches
    (id, mode, room_size, duration_seconds, end_reason, ended_at, started_at)
  values
    (match_type_completed, 'type-battle', 2, 30, 'completed', now(), now() - interval '30 seconds'),
    (match_type_early, 'type-battle', 2, 30, 'default_win', now(), now() - interval '30 seconds'),
    (match_quiz_completed, 'cs-quiz', 2, null, 'completed', now(), now() - interval '30 seconds'),
    (match_quiz_early, 'cs-quiz', 2, null, 'default_win', now(), now() - interval '30 seconds'),
    (match_quiz_forfeited, 'cs-quiz', 2, null, 'completed', now(), now() - interval '30 seconds'),
    (match_math_early, 'math-duel', 2, 30, 'default_win', now(), now() - interval '30 seconds');

  insert into public.match_players
    (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
  select match_type_completed, player_ids[i], i * 10, i, 1, 5, false, null
    from generate_subscripts(player_ids, 1) i;

  -- A high result in a prematurely terminated match must not qualify.
  insert into public.match_players
    (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
  select match_type_early, player_ids[i], 0, 999, 1, 0, false, null
    from generate_subscripts(player_ids, 1) i;

  insert into public.match_players
    (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
  select match_quiz_completed, player_ids[i], 0, null, 1, 5, false, i
    from generate_subscripts(player_ids, 1) i;

  insert into public.match_players
    (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
  select match_quiz_early, player_ids[i], 0, null, 1, 0, true, 999
    from generate_subscripts(player_ids, 1) i;

  insert into public.match_players
    (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
  select match_quiz_forfeited, player_ids[i], 0, null, 1, 0, true, 999
    from generate_subscripts(player_ids, 1) i;

  insert into public.match_players
    (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
  values (match_math_early, player_ids[1], 300, null, 1, 20, false, null);

  -- Create a tie and check the documented created_at/id ordering.
  update public.match_players
    set wpm = 80
    where match_id = match_type_completed and user_id in (player_ids[2], player_ids[3]);

  board := public.get_leaderboard_ranked(
    'type-battle', '12h', now() - interval '1 hour', now() + interval '1 hour', player_ids[1]);
  if jsonb_array_length(board->'top') <> 15 then
    raise exception '12H top list must contain exactly 15 entries';
  end if;
  if board->'me'->>'rank' <> '16' or (board->'me'->>'inTop')::boolean then
    raise exception 'The 16th player must be returned separately, not appended to top';
  end if;
  if (board->'top'->0->>'stat')::numeric <> 16 then
    raise exception 'Type Battle should rank by completed-match WPM and exclude early endings';
  end if;
  select (entry->>'rank')::integer into player_two_rank
    from jsonb_array_elements(board->'top') entry
    where entry->>'username' = (select username from public.profiles where id = player_ids[2]);
  select (entry->>'rank')::integer into player_three_rank
    from jsonb_array_elements(board->'top') entry
    where entry->>'username' = (select username from public.profiles where id = player_ids[3]);
  select id into expected_first_tied_player
    from public.profiles where id in (player_ids[2], player_ids[3])
    order by created_at, id limit 1;
  if (expected_first_tied_player = player_ids[2] and player_two_rank >= player_three_rank) or
     (expected_first_tied_player = player_ids[3] and player_three_rank >= player_two_rank) then
    raise exception 'Equal WPM results must break ties by profile created_at then id';
  end if;

  board := public.get_leaderboard_ranked(
    'cs-quiz', '12h', now() - interval '1 hour', now() + interval '1 hour', player_ids[1]);
  if (board->'top'->0->>'stat')::numeric <> 16 then
    raise exception 'CS Quiz should rank completed correct answers and exclude early endings/forfeits';
  end if;

  board := public.get_leaderboard_ranked(
    'math-duel', '12h', now() - interval '1 hour', now() + interval '1 hour', player_ids[1]);
  if jsonb_array_length(board->'top') <> 0 then
    raise exception 'A prematurely ended Math Duel must not qualify';
  end if;

  board := public.get_leaderboard_ranked('overall', 'all-time', null, null, player_ids[1]);
  if (board->'me'->>'xp')::integer is distinct from (select xp from public.profiles where id = player_ids[1]) or
     (board->'me'->>'stat')::integer is distinct from (select xp from public.profiles where id = player_ids[1]) then
    raise exception 'Overall All Time must return and rank by lifetime profile XP';
  end if;

  begin
    perform public.get_leaderboard_ranked(
      'overall', '12h', now(), now(), player_ids[1]);
  exception when raise_exception then
    if sqlerrm <> '12H leaderboard window start must precede its end' then
      raise;
    end if;
    invalid_window_rejected := true;
  end;
  if not invalid_window_rejected then
    raise exception 'Invalid 12H window was accepted';
  end if;
end;
$$;

rollback;
