# LEAP production test-data reset

**Destructive and project-wide.** These are manual Supabase SQL Editor files. Do not include them in a migration, seed, scheduled job or automated deployment. The reset removes every Supabase Auth account, including admins, unverified signups and users without a profile. It also removes the project's database copy of Auth audit events, including historical events. Confirm that the project is dedicated to LEAP and that all of this history can be discarded.

## Operator checklist

1. Confirm the project reference in the dashboard matches the intended LEAP server. Confirm a recent restorable backup and retain any audit history you need. A successful commit cannot be undone with a later rollback.
2. Use a maintenance window. Stop LEAP servers after draining in-flight saves and pause signups, sign-ins, refreshes, jobs, Storage writes and any SCIM provisioning at the identity provider. Keep traffic paused through verification. Confirm the upstream directory will not recreate the test accounts before resuming provisioning. Leave the provider and its credentials intact.
3. Run [01_preflight.sql](01_preflight.sql) alone as the project's postgres role. Save the result privately. It uses a read-only snapshot, returns counts and metadata, and does not fetch individual users. Verify the five foreign keys below. Inspect all other FKs, triggers, schema warnings, and Storage ownership. Check for other app schemas, custom integrations, unowned uploads with user data, and any external copies. Do not proceed on an error, a STOP, a surprising count, or an unresolved REVIEW.
4. If clear, open a fresh SQL Editor query and run **all** of [02_reset.sql](02_reset.sql) together, including BEGIN and COMMIT. Do not select and run individual lines. There are no project credentials, placeholders or migration steps in the SQL. Every delete and the internal emptiness checks occur in one transaction. If any guard, lock, permission check or deletion fails, the transaction cannot commit. If the session remains in an aborted transaction, issue `ROLLBACK;` there. Recheck the preflight before any retry. If the connection drops near commit, verify the outcome first.
5. Run [03_verify.sql](03_verify.sql) separately. Every present reset target, owned Storage count and summary should read EMPTY with zero rows or zero total. No FAIL is acceptable. Compare KEEP counts with the preflight and confirm absent features did not change. Re-run 01 to check metadata if needed. A nonzero count after commit calls for investigation, not a blind repeat.
6. Start fresh LEAP server processes to discard in-memory rooms, pending callbacks and leaderboard caches. Clear old browser sessions. Before reopening access, account for the remaining lifetime of any issued JWTs. Deleting a user does not immediately invalidate every signed access token. See [Supabase user management](https://supabase.com/docs/guides/auth/managing-user-data#deleting-users).

## Production preflight baseline

The operator reported 14 Auth accounts, 14 profiles, 82 matches, 175 player results, 46 earned badges, 6,471 total XP, no administrator profiles and no user-owned Storage records. These are comparison figures, not live counts or deletion limits. Run the **updated** preflight and investigate discrepancies before proceeding. Record the counts for `auth.scim_tokens` and `auth.sso_providers` separately. Never copy credential values into a report.

## MFA recovery and SCIM provisioning

These four managed tables were present in the production preflight. This version requires them. The Auth API schema was not inspected directly on production. The expected relationships come from the reported foreign keys and the upstream [Supabase MFA migration](https://github.com/supabase/auth/commit/5e4bec6847bb47162f28c4c3ad02af0f51b748f1) and [Supabase SCIM migrations](https://github.com/supabase/auth/commit/9c8b7eeba9d9baa68429790e17388e5b8eef305d).

| Table | Data | Expected result |
| --- | --- | --- |
| `auth.mfa_recovery_code_sets` | Per-user recovery factor and verification state. Both user_id and mfa_factor_id cascade from their respective parents | EMPTY |
| `auth.mfa_recovery_codes` | Individual recovery code hashes and consumption state. mfa_recovery_code_set_id cascades from the set | EMPTY |
| `auth.scim_users` | Provisioned user documents, including soft-deleted or already unlinked records. user_id uses SET NULL. sso_provider_id cascades from the provider | EMPTY |
| `auth.scim_tokens` | Provider credentials. sso_provider_id cascades from the provider. Keep even expired or revoked rows | KEEP, count unchanged |

**Why the deletion order matters.** Removing an Auth account clears the SCIM link but can leave the directory document and username behind. The reset locks the SCIM users table against writes, deletes every resource before deleting accounts and verifies emptiness both immediately and before commit. Direct DELETE permission on this table is required. The recovery records use native cascades. Any leftovers are handled in child-first order and checked again.

The preflight and reset check all six managed foreign keys above, including the three that were outside the first report's target list. A missing, changed, unvalidated or additional key stops the reset. The two provider relationships are checked in the child-to-parent direction. Removing users does not remove providers. Neither tokens nor SSO providers are deletion targets. The reset compares both counts inside the transaction and aborts on a change. The read-only verification reports both as KEEP. Compare their counts manually with the updated preflight. An unreadable or missing configuration count is a failure.

## Reading the preflight

| Status | Meaning |
| --- | --- |
| RESET | Exact rows in a table that will be emptied, including historical rows |
| SUMMARY | Overlapping counts or totals, including XP and featured badge slots. Do not sum these with RESET |
| FK / TRIGGER | Live database definitions to review, including cross-schema dependencies |
| OWNED | Rows with a current or legacy Storage owner. Must be zero |
| KEEP | Auth configuration or migration history. Never a delete target |
| ABSENT | Optional version-dependent table missing. Confirm this is expected. The four managed tables above are required for this project |
| REVIEW | Check other schemas for user data without FKs. For read-only child tables, verify that all rows will cascade. Insufficient rights to clear leftovers abort the reset |
| STOP | Resolve the issue and repeat the preflight |

The scripts never delete Storage metadata or files. Resolve owned uploads separately using supported Storage tools. Preserve static assets. The check covers legacy owner and current owner_id fields on objects, buckets and multipart uploads where present. Service-created objects may have no owner. See [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership).

## What was inspected

The configured project's public OpenAPI metadata exposed five tables with matching columns and four public foreign keys. It also exposed the profile, scoring, badge and ranking RPCs and rls_auto_enable. No RPC was called. The API did not expose the private Auth or Storage schemas, trigger bodies or delete actions. The preflight reads the actual catalogs when run manually. The reset independently checks the five expected cascading keys, unknown public and Auth tables, inbound references, DELETE triggers and rules, table inheritance, ownership and row visibility. It never discovers additional tables to delete via a wildcard.

| Migrations | Data and dependencies |
| --- | --- |
| 001, 002 | profiles.id → auth.users.id. Includes username, role, domain, XP, level and best WPM |
| 003 | match_players.user_id → profiles.id and match_players.match_id → matches.id. Match headers have no user FK. The reset clears headers even with no participants |
| 004 | account_emails.user_id → profiles.id. Private normalized addresses affect later signups |
| 005, 007 | 005 added signup_otp_attempts. 007 removed it and its helper functions. No 006 file exists in this checkout. An unexpected surviving table stops the reset |
| 008, 009 | user_badges.user_id → profiles.id. Featured badges are an array on profiles. Badge definitions are preserved |
| 010 | Adds started_at and correct_answers. Overall and per-game rankings are computed from profiles, matches and match_players. No separate leaderboard or XP ledger appeared |

All five application FKs specify ON DELETE CASCADE in the migrations. Auth normally cascades from users to identities, sessions, factors and one-time tokens, from sessions to refresh tokens and MFA claims, and from factors to challenges. The SQL also checks for remaining rows in the listed Auth tables, including incomplete flows, SAML relay state, OAuth authorizations, consents and client states, and passkey data. It clears remaining rows only on the fixed list. Managed schemas vary by project version. See [Supabase Auth migrations](https://github.com/supabase/auth/tree/master/migrations).

Auth instances, provider and domain configuration, OAuth client registrations, migration history, schema objects, RLS policies, functions, triggers, indexes, sequences and static reference data are outside the delete list. The transaction-local row_security setting raises an error if RLS would silently hide rows. It changes no policy. External platform logs, backups and data in other services are outside this database transaction. See [Supabase Auth audit logs](https://supabase.com/docs/guides/auth/audit-logs).
