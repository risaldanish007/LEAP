alter table public.profiles
  add column featured_badges text[] not null default '{}'::text[];

alter table public.profiles
  add constraint profiles_featured_badges_max_check
  check (cardinality(featured_badges) <= 3);
