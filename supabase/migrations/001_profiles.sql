create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  domain text not null check (
    domain in (
      'python-dev', 'mern', 'dotnet', 'data-science', 'data-analyst',
      'testing', 'flutter', 'ui-ux', 'react-angular'
    )
  ),
  domain_changed_at timestamptz,
  xp integer not null default 0,
  level integer not null default 1,
  best_wpm integer not null default 0,
  role text not null default 'player',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Authenticated users can read profiles"
  on public.profiles for select
  to authenticated
  using (true);

create index profiles_xp_desc_idx on public.profiles (xp desc);
create index profiles_domain_xp_desc_idx on public.profiles (domain, xp desc);
