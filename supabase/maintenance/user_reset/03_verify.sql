-- LEAP | READ ONLY. Run separately after COMMIT, before resuming traffic.
-- Every present target and SUMMARY must be zero. ABSENT is only for optional
-- features. Compare KEEP counts to preflight. Re-run 01 to review schema changes.
-- SCIM users (including NULL user_id) and both MFA recovery tables must be EMPTY.
-- SCIM token and SSO provider counts must match preflight, even when nonzero.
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
), metrics(kind, item, n) as (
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
), checks as (
  select relation as item, category, n,
    case
      when relation in ('auth.scim_tokens', 'auth.sso_providers') and n is null then 'FAIL'
      when oid is null and category <> 'required' then 'ABSENT'
      when category = 'config' then 'KEEP'
      when n = 0 then 'EMPTY'
      else 'FAIL'
    end as result from counts
  union all
  select item, kind, n, case when n = 0 then 'EMPTY' else 'FAIL' end from metrics
)
select result, item, category, n as row_count
from checks order by case when result = 'FAIL' then 0 else 1 end, result, item;
commit;
