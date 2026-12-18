create table public.matches (
  id uuid primary key,
  mode text not null,
  room_size integer not null check (room_size in (2, 4, 6)),
  duration_seconds integer check (duration_seconds in (30, 60, 120)),
  end_reason text not null check (end_reason in ('completed', 'forfeit', 'default_win')),
  ended_at timestamptz not null
);

create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null check (score >= 0),
  wpm integer check (wpm >= 0),
  placement integer not null check (placement >= 1),
  xp_awarded integer not null check (xp_awarded >= 0),
  forfeited boolean not null,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create index match_players_user_created_at_idx
  on public.match_players (user_id, created_at);

alter table public.matches enable row level security;
alter table public.match_players enable row level security;

create policy "Authenticated users can read matches"
  on public.matches for select
  to authenticated
  using (true);

create policy "Authenticated users can read their own match results"
  on public.match_players for select
  to authenticated
  using (user_id = auth.uid());

create or replace function public.leap_level_from_xp(xp integer)
returns integer
language plpgsql
immutable
strict
set search_path = public
as $$
declare
  current_level integer := 1;
  candidate integer;
  threshold integer;
begin
  if xp < 0 then
    return 1;
  end if;

  for candidate in 2..1000 loop
    threshold := round(
      30 * power((candidate - 1)::numeric, 2.5::numeric)
    )::integer;
    if xp < threshold then
      return current_level;
    end if;
    current_level := candidate;
  end loop;

  return current_level;
end;
$$;

create or replace function public.award_match_results(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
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
  insert into public.matches (id, mode, room_size, duration_seconds, end_reason, ended_at)
  values (
    v_match_id,
    payload->>'mode',
    (payload->>'room_size')::integer,
    nullif(payload->>'duration_seconds', '')::integer,
    payload->>'end_reason',
    (payload->>'ended_at')::timestamptz
  )
  on conflict (id) do nothing
  returning id into inserted_match_id;

  if inserted_match_id is null then
    select jsonb_build_object(
      'players', coalesce(
        jsonb_agg(jsonb_build_object(
          'user_id', mp.user_id,
          'total_xp', p.xp,
          'level', p.level,
          'xp_awarded', mp.xp_awarded
        ) order by mp.placement),
        '[]'::jsonb
      )
    )
    into stored_result
    from public.match_players mp
    join public.profiles p on p.id = mp.user_id
    where mp.match_id = v_match_id;

    return stored_result;
  end if;

  -- Lock every profile in the same order to avoid lost updates and deadlocks.
  for player in
    select entry.value
    from jsonb_array_elements(payload->'players') as entry(value)
    order by entry.value->>'user_id'
  loop
    player_id := (player->>'user_id')::uuid;
    select xp into previous_xp
    from public.profiles
    where id = player_id
    for update;
    if not found then
      raise exception 'Profile % does not exist', player_id;
    end if;

    select count(*) into daily_match_count
    from public.match_players
    where user_id = player_id
      and created_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc');

    if daily_match_count < 10 then
      awarded_xp := (player->>'xp_with_bonus')::integer;
    else
      awarded_xp := (player->>'xp_without_bonus')::integer;
    end if;

    insert into public.match_players (
      match_id, user_id, score, wpm, placement, xp_awarded, forfeited
    ) values (
      v_match_id,
      player_id,
      (player->>'score')::integer,
      nullif(player->>'wpm', '')::integer,
      (player->>'placement')::integer,
      awarded_xp,
      (player->>'forfeited')::boolean
    );

    new_xp := previous_xp + awarded_xp;
    new_level := public.leap_level_from_xp(new_xp);
    update public.profiles
    set xp = new_xp,
        level = new_level,
        best_wpm = case
          when nullif(player->>'wpm', '') is null then best_wpm
          else greatest(best_wpm, (player->>'wpm')::integer)
        end
    where id = player_id;

    result_players := result_players || jsonb_build_array(jsonb_build_object(
      'user_id', player_id,
      'total_xp', new_xp,
      'level', new_level,
      'xp_awarded', awarded_xp
    ));
  end loop;

  return jsonb_build_object('players', result_players);
end;
$$;

revoke all on function public.award_match_results(jsonb) from public, anon, authenticated;
grant execute on function public.award_match_results(jsonb) to service_role;
