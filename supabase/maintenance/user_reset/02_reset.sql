-- LEAP | PERMANENT, PROJECT-WIDE TEST ACCOUNT RESET. Not a migration.
-- Run 01_preflight.sql first. Confirm the project, a restorable backup,
-- maintenance mode (including Auth and Storage), and all counts. No exemptions
-- for admins or unverified users. Includes database Auth audit history.
-- Pause SCIM provisioning. Clear directory users, never provider tokens.
-- Run the ENTIRE file together in the Supabase SQL Editor as postgres.
begin;
set local search_path = pg_catalog;
set local row_security = off;
set local lock_timeout = '5s';

do $reset$
declare
  -- Only these exact names can be deleted. Auth features vary by version.
  names constant text[] := array[
    'public.match_players',
    'public.user_badges',
    'public.account_emails',
    'public.matches',
    'public.profiles',
    'auth.users',
    'auth.scim_users',
    'auth.mfa_recovery_codes',
    'auth.mfa_recovery_code_sets',
    'auth.refresh_tokens',
    'auth.mfa_amr_claims',
    'auth.mfa_challenges',
    'auth.mfa_factors',
    'auth.sessions',
    'auth.identities',
    'auth.one_time_tokens',
    'auth.saml_relay_states',
    'auth.flow_state',
    'auth.oauth_authorizations',
    'auth.oauth_consents',
    'auth.oauth_client_states',
    'auth.webauthn_challenges',
    'auth.webauthn_credentials',
    'auth.audit_log_entries'
  ];
  keep constant text[] := array[
    'auth.instances',
    'auth.schema_migrations',
    'auth.sso_domains',
    'auth.sso_providers',
    'auth.scim_tokens',
    'auth.saml_providers',
    'auth.oauth_clients',
    'auth.custom_oauth_providers'
  ];
  storage_tables constant text[] := array[
    'storage.objects',
    'storage.buckets',
    'storage.s3_multipart_uploads'
  ];
  target_ids oid[] := array[]::oid[];
  name_to_check text;
  rel regclass;
  problem text;
  occupied boolean;
  provider_count bigint;
  token_count bigint;
begin
  -- Missing LEAP tables, insufficient privileges or contention abort the transaction.
  lock table only auth.users, only public.profiles, only public.matches,
    only public.match_players, only public.account_emails, only public.user_badges
    in share row exclusive mode;

  -- The lock loop below requires DELETE to hold off SCIM inserts until commit.
  if not has_table_privilege('auth.scim_users', 'DELETE') then
    raise exception 'Direct DELETE on auth.scim_users is required to prevent orphaned resources';
  end if;
  select count(*) into provider_count from only auth.sso_providers;
  select count(*) into token_count from only auth.scim_tokens;

  foreach name_to_check in array names loop
    rel := to_regclass(name_to_check);
    if rel is null then
      continue; -- Missing required Auth relations also fail the FK checks below.
    end if;
    if not exists (select 1 from pg_class where oid = rel and relkind = 'r')
       or not has_table_privilege(rel, 'SELECT') or row_security_active(rel) then
      raise exception 'Cannot safely inspect % as an ordinary table', name_to_check;
    end if;
    target_ids := array_append(target_ids, rel::oid);
    -- Some managed child tables are readable and only clear through cascades.
    if has_table_privilege(rel, 'DELETE') then
      execute format('lock table only %s in share row exclusive mode', rel);
    end if;
  end loop;

  select c.oid::regclass::text into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'auth') and c.relkind in ('r','p','m','f')
    and not (c.oid = any(target_ids))
    and not ((n.nspname || '.' || c.relname) = any(keep))
  limit 1;
  if found then
    raise exception 'Unclassified table or materialized view: %. Review before resetting.', problem;
  end if;

  if exists (select 1 from pg_inherits where inhparent = any(target_ids) or inhrelid = any(target_ids)) then
    raise exception 'Unexpected table inheritance or partitioning on a reset target';
  end if;

  -- Verify LEAP and the managed MFA / SCIM boundaries. c = CASCADE, n = SET NULL.
  select e.child || '.' || e.col into problem
  from (values
    ('public.profiles', 'id', 'auth.users', 'c'),
    ('public.account_emails', 'user_id', 'public.profiles', 'c'),
    ('public.user_badges', 'user_id', 'public.profiles', 'c'),
    ('public.match_players', 'user_id', 'public.profiles', 'c'),
    ('public.match_players', 'match_id', 'public.matches', 'c'),
    ('auth.mfa_recovery_codes', 'mfa_recovery_code_set_id', 'auth.mfa_recovery_code_sets', 'c'),
    ('auth.mfa_recovery_code_sets', 'user_id', 'auth.users', 'c'),
    ('auth.mfa_recovery_code_sets', 'mfa_factor_id', 'auth.mfa_factors', 'c'),
    ('auth.scim_users', 'user_id', 'auth.users', 'n'),
    ('auth.scim_users', 'sso_provider_id', 'auth.sso_providers', 'c'),
    ('auth.scim_tokens', 'sso_provider_id', 'auth.sso_providers', 'c')
  ) as e(child, col, parent, action)
  where not exists (
    select 1 from pg_constraint f
    join pg_attribute a on a.attrelid = f.conrelid and f.conkey = array[a.attnum]
    join pg_attribute b on b.attrelid = f.confrelid and f.confkey = array[b.attnum]
    where f.contype = 'f' and f.convalidated and f.confdeltype::text = e.action
      and f.conrelid = to_regclass(e.child) and a.attname = e.col
      and f.confrelid = to_regclass(e.parent) and b.attname = 'id'
  ) limit 1;
  if found then
    raise exception 'Missing or changed foreign key for %', problem;
  end if;
  -- Reject additional foreign keys on these four tables, even to other reset targets.
  if (select count(*) from pg_constraint where contype = 'f' and conrelid in (
      'auth.mfa_recovery_code_sets'::regclass, 'auth.mfa_recovery_codes'::regclass,
      'auth.scim_users'::regclass, 'auth.scim_tokens'::regclass
  )) <> 6 then
    raise exception 'Unexpected MFA recovery or SCIM foreign key. Review the preflight.';
  end if;

  -- Never follow a cascade, SET NULL or SET DEFAULT into an unlisted table.
  -- Legacy Storage NO ACTION / RESTRICT constraints cannot modify stored data.
  select f.conrelid::regclass::text || '.' || f.conname into problem
  from pg_constraint f
  where f.contype = 'f' and f.confrelid = any(target_ids) and not (f.conrelid = any(target_ids))
    and not (f.confdeltype in ('a','r') and f.conrelid::regclass::text = any(storage_tables))
  limit 1;
  if found then
    raise exception 'Unexpected external reference: %', problem;
  end if;

  select t.tgrelid::regclass::text || '.' || t.tgname into problem
  from pg_trigger t where t.tgrelid = any(target_ids) and not t.tgisinternal
    and t.tgenabled <> 'D' and (t.tgtype & 8) <> 0
  limit 1;
  if found then
    raise exception 'Review custom DELETE trigger % before resetting', problem;
  end if;
  if exists (select 1 from pg_rewrite where ev_class = any(target_ids) and ev_type = '4') then
    raise exception 'Review custom DELETE rules before resetting';
  end if;

  -- Storage metadata must never be removed via SQL. Check current and legacy ownership.
  foreach name_to_check in array storage_tables loop
    rel := to_regclass(name_to_check);
    if rel is null then continue; end if;
    if not exists (select 1 from pg_attribute where attrelid = rel
                   and not attisdropped and attname in ('owner_id','owner')) then
      raise exception 'Unknown ownership layout on %', rel;
    end if;
    execute format($q$select exists (select 1 from %s as s
      where coalesce(nullif(to_jsonb(s)->>'owner_id', ''), nullif(to_jsonb(s)->>'owner', '')) is not null)$q$, rel)
      into occupied;
    if occupied then
      raise exception 'Owned rows in %. Resolve through Storage before resetting.', rel;
    end if;
  end loop;

  -- The directory resource survives account deletion with user_id set to NULL.
  -- Include already unlinked and soft-deleted resources. Keep providers and tokens.
  delete from only auth.scim_users;
  if exists (select 1 from only auth.scim_users) then
    raise exception 'SCIM resources remain. Refusing to delete accounts.';
  end if;

  -- Match headers can outlive every participant. Clear them explicitly too.
  delete from only public.match_players;
  delete from only public.user_badges;
  delete from only public.account_emails;
  delete from only public.matches;
  delete from only public.profiles;
  delete from only auth.users;

  -- Recovery sets cascade from users/factors, individual codes from their sets.
  -- For leftovers, the list orders individual codes before sets and factors.
  -- Also cover unlinked/legacy tokens, pending flows and database Auth history.
  foreach name_to_check in array names loop
    if name_to_check in ('auth.users', 'auth.scim_users') or name_to_check not like 'auth.%' then continue; end if;
    rel := to_regclass(name_to_check);
    if rel is null then continue; end if;
    if not (rel::oid = any(target_ids)) then raise exception 'Schema changed: %', rel; end if;
    execute format('select exists (select 1 from only %s)', rel) into occupied;
    if occupied then
      if not has_table_privilege(rel, 'DELETE') then
        raise exception 'Cannot clear remaining rows in %. No grants changed.', rel;
      end if;
      execute format('delete from only %s', rel);
    end if;
  end loop;

  set constraints all immediate;
  if (select count(*) from only auth.scim_tokens) <> token_count
     or (select count(*) from only auth.sso_providers) <> provider_count then
    raise exception 'Provisioning configuration counts changed. Rolling back.';
  end if;
  foreach name_to_check in array names loop
    rel := to_regclass(name_to_check);
    if rel is null then continue; end if;
    execute format('select exists (select 1 from only %s)', rel) into occupied;
    if occupied then
      raise exception 'Reset incomplete: rows remain in %. Rolling back.', rel;
    end if;
  end loop;
end;
$reset$;

commit;
