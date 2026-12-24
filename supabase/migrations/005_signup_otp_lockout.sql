-- The server stores a SHA-256 email key, not the email address or OTP.
create table public.signup_otp_attempts (
  email_key text primary key check (email_key ~ '^[0-9a-f]{64}$'),
  attempts integer not null default 0 check (attempts between 0 and 5),
  resend_count integer not null default 0 check (resend_count between 0 and 5),
  resend_cooldown_until timestamptz,
  resend_locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.signup_otp_attempts enable row level security;
revoke all on public.signup_otp_attempts from public, anon, authenticated;

create or replace function public.claim_signup_otp_attempt(p_email_key text)
returns table(allowed boolean, attempts integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
begin
  insert into public.signup_otp_attempts as saved (email_key, attempts, updated_at)
  values (p_email_key, 1, now())
  on conflict (email_key) do update
    set attempts = saved.attempts + 1, updated_at = now()
    where saved.attempts < 5
  returning attempts into current_attempts;

  if found then
    return query select true, current_attempts;
  else
    select saved.attempts into current_attempts
    from public.signup_otp_attempts saved where saved.email_key = p_email_key;
    return query select false, coalesce(current_attempts, 5);
  end if;
end;
$$;

create or replace function public.release_signup_otp_attempt(p_email_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.signup_otp_attempts
  set attempts = greatest(attempts - 1, 0), updated_at = now()
  where email_key = p_email_key;
$$;

create or replace function public.claim_signup_otp_resend(p_email_key text)
returns table(allowed boolean, wait_seconds integer, locked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.signup_otp_attempts%rowtype;
  seconds_left integer;
begin
  insert into public.signup_otp_attempts (email_key) values (p_email_key)
  on conflict (email_key) do nothing;
  select * into saved from public.signup_otp_attempts where email_key = p_email_key for update;

  if saved.resend_locked_until is not null and saved.resend_locked_until <= now() then
    update public.signup_otp_attempts
    set resend_count = 0,
        resend_locked_until = null,
        resend_cooldown_until = null,
        updated_at = now()
    where email_key = p_email_key;
    saved.resend_count := 0;
    saved.resend_locked_until := null;
    saved.resend_cooldown_until := null;
  end if;

  if saved.resend_locked_until is not null and saved.resend_locked_until > now() then
    seconds_left := ceil(extract(epoch from (saved.resend_locked_until - now())))::integer;
    return query select false, seconds_left, true;
    return;
  end if;
  if saved.resend_cooldown_until is not null and saved.resend_cooldown_until > now() then
    seconds_left := ceil(extract(epoch from (saved.resend_cooldown_until - now())))::integer;
    return query select false, seconds_left, false;
    return;
  end if;
  if saved.resend_count >= 5 then
    update public.signup_otp_attempts
    set resend_locked_until = now() + interval '15 minutes', updated_at = now()
    where email_key = p_email_key;
    return query select false, 900, true;
    return;
  end if;

  update public.signup_otp_attempts
  set resend_count = resend_count + 1,
      resend_cooldown_until = now() + interval '60 seconds',
      resend_locked_until = null,
      updated_at = now()
  where email_key = p_email_key;
  return query select true, 0, false;
end;
$$;

create or replace function public.release_signup_otp_resend(p_email_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.signup_otp_attempts
  set resend_count = greatest(resend_count - 1, 0),
      resend_cooldown_until = null,
      updated_at = now()
  where email_key = p_email_key;
$$;

create or replace function public.reset_signup_otp_failures(p_email_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.signup_otp_attempts set attempts = 0, updated_at = now()
  where email_key = p_email_key;
$$;

create or replace function public.clear_signup_otp_attempts(p_email_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.signup_otp_attempts where email_key = p_email_key;
$$;

revoke all on function public.claim_signup_otp_attempt(text) from public, anon, authenticated;
revoke all on function public.release_signup_otp_attempt(text) from public, anon, authenticated;
revoke all on function public.claim_signup_otp_resend(text) from public, anon, authenticated;
revoke all on function public.release_signup_otp_resend(text) from public, anon, authenticated;
revoke all on function public.reset_signup_otp_failures(text) from public, anon, authenticated;
revoke all on function public.clear_signup_otp_attempts(text) from public, anon, authenticated;
grant execute on function public.claim_signup_otp_attempt(text) to service_role;
grant execute on function public.release_signup_otp_attempt(text) to service_role;
grant execute on function public.claim_signup_otp_resend(text) to service_role;
grant execute on function public.release_signup_otp_resend(text) to service_role;
grant execute on function public.reset_signup_otp_failures(text) to service_role;
grant execute on function public.clear_signup_otp_attempts(text) to service_role;
