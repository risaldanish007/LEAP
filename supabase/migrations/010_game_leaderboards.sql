-- Add only authoritative per-match statistics that were not previously saved.
alter table public.matches
  add column started_at timestamptz;

alter table public.match_players
  add column correct_answers integer check (correct_answers >= 0);

create index matches_mode_ended_at_idx
  on public.matches (mode, ended_at desc);
create index match_players_leaderboard_idx
  on public.match_players (match_id, score desc, wpm desc)
  where forfeited = false;

-- Existing rows intentionally keep null start/correct-answer data.
-- Replace the function body from 003 with the same transaction and idempotency
-- behavior, extending only the stored match and player columns.
create or replace function public.award_match_results(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_match_id uuid := (payload->>'match_id')::uuid;
  inserted_match_id uuid;
  player jsonb;
  player_id uuid;
  previous_xp integer;
  new_xp integer;
  new_level integer;
  awarded_xp integer;
  daily_match_count integer;
  result_players jsonb := '[]'::jsonb;
  stored_result jsonb;
begin
  insert into public.matches (id, mode, room_size, duration_seconds, end_reason, ended_at, started_at)
  values (v_match_id, payload->>'mode', (payload->>'room_size')::integer,
    nullif(payload->>'duration_seconds', '')::integer, payload->>'end_reason',
    (payload->>'ended_at')::timestamptz, nullif(payload->>'started_at', '')::timestamptz)
  on conflict (id) do nothing returning id into inserted_match_id;

  if inserted_match_id is null then
    select jsonb_build_object('players', coalesce(jsonb_agg(jsonb_build_object(
      'user_id', mp.user_id, 'total_xp', p.xp, 'level', p.level,
      'xp_awarded', mp.xp_awarded) order by mp.placement), '[]'::jsonb))
    into stored_result from public.match_players mp
    join public.profiles p on p.id = mp.user_id where mp.match_id = v_match_id;
    return stored_result;
  end if;

  for player in
    select entry.value from jsonb_array_elements(payload->'players') as entry(value)
    order by entry.value->>'user_id'
  loop
    player_id := (player->>'user_id')::uuid;
    select xp into previous_xp from public.profiles where id = player_id for update;
    if not found then raise exception 'Profile % does not exist', player_id; end if;

    select count(*) into daily_match_count from public.match_players
    where user_id = player_id
      and created_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc');
    if daily_match_count < 10 then awarded_xp := (player->>'xp_with_bonus')::integer;
    else awarded_xp := (player->>'xp_without_bonus')::integer; end if;

    insert into public.match_players
      (match_id, user_id, score, wpm, placement, xp_awarded, forfeited, correct_answers)
    values (v_match_id, player_id, (player->>'score')::integer,
      nullif(player->>'wpm', '')::integer, (player->>'placement')::integer,
      awarded_xp, (player->>'forfeited')::boolean,
      nullif(player->>'correct_answers', '')::integer);

    new_xp := previous_xp + awarded_xp;
    new_level := public.leap_level_from_xp(new_xp);
    update public.profiles set xp = new_xp, level = new_level,
      best_wpm = case when nullif(player->>'wpm', '') is null then best_wpm
        else greatest(best_wpm, (player->>'wpm')::integer) end where id = player_id;
    result_players := result_players || jsonb_build_array(jsonb_build_object(
      'user_id', player_id, 'total_xp', new_xp, 'level', new_level,
      'xp_awarded', awarded_xp));
  end loop;
  return jsonb_build_object('players', result_players);
end;
$$;

revoke all on function public.award_match_results(jsonb) from public, anon, authenticated;
grant execute on function public.award_match_results(jsonb) to service_role;

create index if not exists matches_leaderboard_window_idx
  on public.matches (ended_at desc, mode, end_reason);
create index if not exists match_players_leaderboard_user_idx
  on public.match_players (match_id, user_id) include (score, wpm, correct_answers, xp_awarded)
  where forfeited = false;

create or replace function public.get_leaderboard_ranked(
  p_category text,
  p_time_filter text,
  p_window_start timestamptz,
  p_window_end timestamptz,
  p_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  result jsonb;
begin
  if p_category not in ('overall','type-battle','cs-quiz','math-duel') or
     p_time_filter not in ('all-time','12h') then
    raise exception 'Invalid leaderboard filter';
  end if;
  if p_time_filter = '12h' and (p_window_start is null or p_window_end is null) then
    raise exception '12H leaderboard requires a time window';
  end if;
  if p_time_filter = '12h' and p_window_start >= p_window_end then
    raise exception '12H leaderboard window start must precede its end';
  end if;
  if p_category = 'overall' and p_time_filter = 'all-time' then
    with ranked_profiles as (
      select p.id,p.username,p.domain,p.level,p.xp,p.created_at,
        row_number() over(order by p.xp desc,p.created_at asc,p.id asc) as rank
      from public.profiles p where p.xp > 0
    ), top_profiles as (
      select jsonb_agg(jsonb_build_object('rank',rank,'username',username,'domain',domain,
        'level',level,'xp',xp,'stat',xp) order by rank) as rows
      from ranked_profiles where rank <= 50
    ), my_profile as (
      select jsonb_build_object('rank',rank,'username',username,'domain',domain,
        'level',level,'xp',xp,'stat',xp,'inTop',rank <= 50) as entry
      from ranked_profiles where id = p_user_id
    )
    select jsonb_build_object('top',coalesce(top_profiles.rows,'[]'::jsonb),
      'me',my_profile.entry,'category',p_category,'timeFilter',p_time_filter,'resetsAt',null)
      into result from top_profiles left join my_profile on true;
    return result;
  end if;
  with aggregated as (
    select p.id, p.username, p.domain, p.level, p.xp, p.created_at,
      case when p_category = 'overall' and p_time_filter = 'all-time' then p.xp::numeric
        when p_category = 'overall' then sum(mp.xp_awarded)::numeric
        when p_category = 'type-battle' then max(mp.wpm)::numeric
        when p_category = 'cs-quiz' then max(mp.correct_answers)::numeric
        when p_category = 'math-duel' then max(mp.score::numeric * 60 / nullif(m.duration_seconds,0)) end as stat
    from public.match_players mp
    join public.matches m on m.id = mp.match_id
    join public.profiles p on p.id = mp.user_id
    where (p_category = 'overall' or (not mp.forfeited and m.mode = p_category))
      and (p_category not in ('type-battle','cs-quiz') or m.end_reason = 'completed')
      and (p_category <> 'math-duel' or (m.end_reason = 'completed' and m.duration_seconds in (30,60,120) and m.started_at is not null))
      and (p_time_filter <> '12h' or (m.ended_at >= p_window_start and m.ended_at < p_window_end))
    group by p.id
  ), ranked as (
    select a.*, row_number() over(order by stat desc, created_at asc, id asc) as rank
    from aggregated a where stat is not null and stat > 0
  ), top_rows as (
    select jsonb_agg(jsonb_build_object('rank',rank,'username',username,'domain',domain,
      'level',level,'xp',xp,
      'stat',round(stat,1)) order by rank) as rows
    from ranked where rank <= case when p_time_filter = '12h' then 15 else 50 end
  ), mine as (
    select jsonb_build_object('rank',rank,'username',username,'domain',domain,'level',level,
      'xp',xp,
      'stat',round(stat,1),'inTop',rank <= case when p_time_filter = '12h' then 15 else 50 end) as entry
    from ranked where id = p_user_id
  )
  select jsonb_build_object('top',coalesce(top_rows.rows,'[]'::jsonb),
    'me',mine.entry,'category',p_category,'timeFilter',p_time_filter,
    'resetsAt',case when p_time_filter='12h' then p_window_end else null end)
    into result from top_rows left join mine on true;
  return result;
end;
$$;

revoke all on function public.get_leaderboard_ranked(text,text,timestamptz,timestamptz,uuid) from public, anon, authenticated;
grant execute on function public.get_leaderboard_ranked(text,text,timestamptz,timestamptz,uuid) to service_role;
