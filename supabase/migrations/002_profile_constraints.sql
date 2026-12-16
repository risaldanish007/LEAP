alter table public.profiles
  add constraint profiles_role_check check (role in ('player', 'admin'));

alter table public.profiles
  add constraint profiles_best_wpm_check check (best_wpm >= 0);

alter table public.profiles
  add constraint profiles_xp_check check (xp >= 0);

alter table public.profiles
  add constraint profiles_level_check check (level >= 1);