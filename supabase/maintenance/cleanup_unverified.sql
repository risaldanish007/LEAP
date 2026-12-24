-- Run manually. This permanently deletes Supabase Auth users that never
-- confirmed their email within seven days (their cascading profiles are removed).
delete from auth.users
where email_confirmed_at is null
  and created_at < now() - interval '7 days';
