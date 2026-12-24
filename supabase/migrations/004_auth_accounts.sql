do $$
declare
  collisions text;
begin
  select string_agg(names.username, ', ' order by names.username) into collisions
  from (
    select username
    from public.profiles
    where lower(username) in (
      select lower(username) from public.profiles group by lower(username) having count(*) > 1
    )
  ) as names;
  if collisions is not null then
    raise exception 'Case-insensitive username collisions must be renamed first: %', collisions;
  end if;
end;
$$;

create unique index profiles_username_lower_uidx on public.profiles (lower(username));

create table public.account_emails (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email_normalized text not null unique,
  created_at timestamptz not null default now()
);
alter table public.account_emails enable row level security;
revoke all on public.account_emails from public, anon, authenticated;

create or replace function public.leap_normalize_email(input_email text)
returns text
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  normalized text := lower(btrim(input_email));
  local_part text;
  email_domain text;
begin
  if position('@' in normalized) = 0 then return normalized; end if;
  local_part := split_part(normalized, '@', 1);
  email_domain := split_part(normalized, '@', 2);
  if email_domain in ('gmail.com', 'googlemail.com') then
    local_part := replace(split_part(local_part, '+', 1), '.', '');
    email_domain := 'gmail.com';
  end if;
  return local_part || '@' || email_domain;
end;
$$;

do $$
begin
  with users_normalized as (
    select u.id, public.leap_normalize_email(u.email) as email_normalized, u.created_at,
      row_number() over (partition by public.leap_normalize_email(u.email) order by u.created_at, u.id) as address_rank
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.email is not null
  )
  insert into public.account_emails (user_id, email_normalized, created_at)
  select id, email_normalized, created_at from users_normalized where address_rank = 1
  on conflict (user_id) do nothing;
end;
$$;

create or replace function public.create_profile(
  p_user_id uuid,
  p_username text,
  p_domain text,
  p_email_normalized text
)
returns setof public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_profile public.profiles%rowtype;
  violated_constraint text;
  account_email text;
  is_confirmed boolean;
begin
  select email, email_confirmed_at is not null into account_email, is_confirmed
  from auth.users where id = p_user_id;
  if account_email is null or not coalesce(is_confirmed, false) then
    raise exception using message = 'EMAIL_NOT_VERIFIED';
  end if;
  if public.leap_normalize_email(account_email) <> public.leap_normalize_email(p_email_normalized) then
    raise exception using message = 'EMAIL_MISMATCH';
  end if;
  if length(p_username) not between 3 and 16 or p_username !~ '^[A-Za-z0-9_]+$' then
    raise exception using message = 'INVALID_USERNAME';
  end if;
  if lower(p_username) = any(array['admin','administrator','support','leap','moderator','system','root','null','undefined','owner','staff','help','security','api','official'])
    or lower(p_username) ~ '(fuck|shit|bitch|asshole|cunt)' then
    raise exception using message = 'INVALID_USERNAME';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into current_profile from public.profiles where id = p_user_id;
  if found then return next current_profile; return; end if;

  begin
    insert into public.profiles (id, username, domain) values (p_user_id, p_username, p_domain)
      returning * into current_profile;
    insert into public.account_emails (user_id, email_normalized) values (p_user_id, public.leap_normalize_email(p_email_normalized));
  exception when unique_violation then
    get stacked diagnostics violated_constraint = constraint_name;
    if violated_constraint = 'account_emails_email_normalized_key' then
      raise exception using message = 'EMAIL_ALREADY_REGISTERED';
    end if;
    raise exception using message = 'USERNAME_TAKEN';
  end;
  return next current_profile;
end;
$$;

revoke all on function public.create_profile(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_profile(uuid, text, text, text) to service_role;

-- Existing duplicate normalized addresses intentionally retain only the earliest account.
select u.id, u.email, u.created_at
from auth.users u
join public.profiles p on p.id = u.id
where u.email is not null
  and not exists (select 1 from public.account_emails ae where ae.user_id = u.id)
order by u.created_at, u.id;
