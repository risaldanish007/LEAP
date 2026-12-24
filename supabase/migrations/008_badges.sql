create table public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_id text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
alter table public.user_badges enable row level security;
create policy user_badges_select_own on public.user_badges for select to authenticated using (auth.uid() = user_id);
revoke all on public.user_badges from anon, authenticated;
grant select on public.user_badges to authenticated;
grant all on public.user_badges to service_role;

create or replace function public.leap_user_badge_stats(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'winsByMode', jsonb_build_object(
      'type-battle', count(*) filter (where m.mode = 'type-battle' and mp.placement = 1 and not mp.forfeited and m.end_reason IS DISTINCT FROM 'default_win'),
      'cs-quiz', count(*) filter (where m.mode = 'cs-quiz' and mp.placement = 1 and not mp.forfeited and m.end_reason IS DISTINCT FROM 'default_win')
    ),
    'bestWpm', coalesce(max(mp.wpm) filter (where m.mode = 'type-battle' and not mp.forfeited and m.end_reason IS DISTINCT FROM 'default_win'), 0)
  ) from public.match_players mp join public.matches m on m.id = mp.match_id where mp.user_id = p_user_id;
$$;
revoke all on function public.leap_user_badge_stats(uuid) from public, anon, authenticated;
grant execute on function public.leap_user_badge_stats(uuid) to service_role;
