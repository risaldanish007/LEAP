-- LEAP | READ ONLY. Run this file alone, on the intended project, as postgres.
-- Pause writers first. Do not proceed on STOP or unresolved REVIEW entries.
-- RESET = exact table count. SUMMARY values overlap, so do not add them.
-- OWNED counts Storage ownership only. KEEP rows are outside the reset.
begin transaction isolation level repeatable read read only;
set local search_path = pg_catalog;
-- Fail rather than silently count a subset of rows under RLS.
set local row_security = off;

-- Fixed names only. Resolve optional Auth features at runtime. query_to_xml
-- lets one read-only SELECT count a table only when it exists, without DDL.
with scope(relation, category) as (
  values
    ('public.match_players', 'required'),
    ('public.user_badges', 'required'),
    ('public.account_emails', 'required'),
    ('public.matches', 'required'),
    ('public.profiles', 'required'),
    ('auth.users', 'required'),
    ('auth.scim_users', 'required'),
    ('auth.mfa_recovery_codes', 'required'),
    ('auth.mfa_recovery_code_sets', 'required'),
    ('auth.refresh_tokens', 'auth data'),
    ('auth.mfa_amr_claims', 'auth data'),
    ('auth.mfa_challenges', 'auth data'),
    ('auth.mfa_factors', 'auth data'),
    ('auth.sessions', 'auth data'),
    ('auth.identities', 'auth data'),
    ('auth.one_time_tokens', 'auth data'),
    ('auth.saml_relay_states', 'auth data'),
    ('auth.flow_state', 'auth data'),
    ('auth.oauth_authorizations', 'auth data'),
    ('auth.oauth_consents', 'auth data'),
    ('auth.oauth_client_states', 'auth data'),
    ('auth.webauthn_challenges', 'auth data'),
    ('auth.webauthn_credentials', 'auth data'),
    ('auth.audit_log_entries', 'auth data'),
    ('storage.objects', 'storage'),
    ('storage.buckets', 'storage'),
    ('storage.s3_multipart_uploads', 'storage'),
    ('auth.instances', 'config'),
    ('auth.schema_migrations', 'config'),
    ('auth.sso_domains', 'config'),
    ('auth.sso_providers', 'config'),
    ('auth.scim_tokens', 'config'),
    ('auth.saml_providers', 'config'),
    ('auth.oauth_clients', 'config'),
    ('auth.custom_oauth_providers', 'config')
), inventory as (
  select s.*, to_regclass(s.relation) as oid from scope s
), counts as materialized (
  select i.*,
    case when c.relkind = 'r' and has_table_privilege(i.oid, 'SELECT') then
      (xpath('/table/row/n/text()', query_to_xml(
        format('select count(*) as n from only %s as s %s', i.oid,
          case when i.category = 'storage' then
            $filter$where coalesce(nullif(to_jsonb(s)->>'owner_id', ''), nullif(to_jsonb(s)->>'owner', '')) is not null$filter$
          else '' end),
        false, false, ''
      )))[1]::text::bigint
    end as n
  from inventory i left join pg_class c on c.oid = i.oid
), targets as (
  select oid from inventory where category in ('required', 'auth data') and oid is not null
), expected_auth_fk(child, col, parent, action) as (
  -- Confirm the provider and account boundaries. c = CASCADE, n = SET NULL.
  values
    ('auth.mfa_recovery_codes', 'mfa_recovery_code_set_id', 'auth.mfa_recovery_code_sets', 'c'),
    ('auth.mfa_recovery_code_sets', 'user_id', 'auth.users', 'c'),
    ('auth.mfa_recovery_code_sets', 'mfa_factor_id', 'auth.mfa_factors', 'c'),
    ('auth.scim_users', 'user_id', 'auth.users', 'n'),
    ('auth.scim_users', 'sso_provider_id', 'auth.sso_providers', 'c'),
    ('auth.scim_tokens', 'sso_provider_id', 'auth.sso_providers', 'c')
), managed_fk as (
  select f.oid, e.child, e.col
  from pg_constraint f
  join pg_attribute a on a.attrelid = f.conrelid and f.conkey = array[a.attnum]
  join pg_attribute b on b.attrelid = f.confrelid and f.confkey = array[b.attnum]
  join expected_auth_fk e on f.conrelid = to_regclass(e.child) and a.attname = e.col
    and f.confrelid = to_regclass(e.parent) and b.attname = 'id'
    and f.confdeltype::text = e.action
  where f.contype = 'f' and f.convalidated
), metrics(status, item, row_count) as (
  select 'SUMMARY', 'Profiles with admin role', count(*) from public.profiles where role = 'admin'
  union all
  select 'SUMMARY', 'Auth accounts without a profile', count(*) from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
  union all
  select 'SUMMARY', 'Overall leaderboard entries', count(*) from public.profiles where xp > 0
  union all
  select 'SUMMARY', 'Total profile XP', coalesce(sum(xp), 0) from public.profiles
  union all
  select 'SUMMARY', 'Total awarded XP', coalesce(sum(xp_awarded), 0) from public.match_players
  union all
  select 'SUMMARY', 'Profiles with best WPM', count(*) from public.profiles where best_wpm > 0
  union all
  select 'SUMMARY', 'Featured badge slots in use', coalesce(sum(cardinality(featured_badges)), 0)
    from public.profiles
  union all
  select 'SUMMARY', 'Matches without player rows', count(*) from public.matches m
    where not exists (select 1 from public.match_players mp where mp.match_id = m.id)
), report as (
  select case
    when oid is null and category = 'required' then 'STOP'
    when relation in ('auth.scim_tokens', 'auth.sso_providers') and n is null then 'STOP'
    when oid is null then 'ABSENT'
    when category = 'config' then 'KEEP'
    when n is null then 'STOP'
    when category = 'storage' and n > 0 then 'STOP'
    when category = 'storage' then 'OWNED'
    when relation = 'auth.scim_users' and not has_table_privilege(oid, 'DELETE') then 'STOP'
    when n > 0 and not has_table_privilege(oid, 'DELETE') then 'REVIEW'
    else 'RESET'
  end as status, relation as item, n as row_count,
  case
    when oid is null then category || ' table missing'
    when relation in ('auth.scim_tokens', 'auth.sso_providers') and n is null then 'Cannot verify provisioning configuration'
    when relation = 'auth.scim_tokens' then 'Provider credentials, including expired or revoked tokens. Preserve all rows.'
    when category = 'config' then 'Preserved Auth configuration or migration history'
    when category = 'storage' then 'Owned rows only. Review Storage through its API before resetting.'
    when n is null then 'Cannot verify an ordinary readable table'
    when relation = 'auth.scim_users' and not has_table_privilege(oid, 'DELETE') then 'SET NULL cannot remove SCIM resources. Direct DELETE required.'
    when relation = 'auth.scim_users' then 'Delete all provisioned resources first, including unlinked and soft-deleted rows.'
    when n > 0 and not has_table_privilege(oid, 'DELETE') then 'No direct DELETE. Only FK cascades may clear these rows.'
    else 'All rows, including historical or unlinked data'
  end as detail
  from counts
  union all
  select 'STOP', e.child || '.' || e.col, null::bigint,
    'Expected one validated FK to ' || e.parent || '(id) ON DELETE ' ||
      case e.action when 'n' then 'SET NULL' else 'CASCADE' end
  from expected_auth_fk e
  where (select count(*) from managed_fk m where m.child = e.child and m.col = e.col) <> 1
  union all
  select 'STOP', c.oid::regclass::text, null::bigint, 'Unclassified data table or materialized view'
  from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
  where ns.nspname in ('public', 'auth') and c.relkind in ('r','p','m','f')
    and not exists (select 1 from inventory i where i.oid = c.oid)
  union all
  select case when f.conrelid in (select to_regclass(child) from expected_auth_fk)
                    and not exists (select 1 from managed_fk m where m.oid = f.oid)
              then 'STOP'
              when f.confrelid in (select oid from targets)
                    and f.conrelid not in (select oid from targets)
                    and not (f.confdeltype in ('a','r') and f.conrelid in
                      (select oid from inventory where category = 'storage' and oid is not null))
              then 'STOP' else 'FK' end,
    f.conrelid::regclass::text || '.' || f.conname, null,
    pg_get_constraintdef(f.oid)
  from pg_constraint f where f.contype = 'f'
    and (f.confrelid in (select oid from targets) or f.conrelid in (select oid from targets)
         or f.conrelid = to_regclass('auth.scim_tokens'))
  union all
  select case when t.tgenabled <> 'D' and (t.tgtype & 8) <> 0 then 'STOP' else 'TRIGGER' end,
    t.tgrelid::regclass::text || '.' || t.tgname, null, pg_get_triggerdef(t.oid)
  from pg_trigger t where not t.tgisinternal and t.tgrelid in (select oid from targets)
  union all
  select 'STOP', r.ev_class::regclass::text || '.' || r.rulename, null, 'DELETE rewrite rule'
  from pg_rewrite r where r.ev_type = '4' and r.ev_class in (select oid from targets)
  union all
  select 'REVIEW', c.oid::regclass::text, null, 'Other schema. Check for application data without foreign keys.'
  from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
  where c.relkind in ('r','p','m','f') and ns.nspname !~ '^pg_'
    and ns.nspname not in ('public','auth','storage','information_schema','extensions',
      'realtime','supabase_functions','supabase_migrations','vault','net','cron','graphql','graphql_public')
    and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass
      and d.objid = c.oid and d.deptype = 'e')
  union all
  select *, 'Overlapping diagnostic count or total' from metrics
)
select * from report
order by case status when 'STOP' then 0 when 'REVIEW' then 1 when 'RESET' then 2 else 3 end,
  status, item;
commit;
