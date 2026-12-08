# Auth V2 migration-history reconciliation audit

**Audit date:** 2026-12-08  
**Branch:** `integration/auth-v2-production-20261208`  
**Scope:** Read-only comparison only. No schema changes or migration-history repairs were performed by this audit.

## Observed state

- Production project: `qfakyudgidsumeuoqoot`
- Production migration history: 73 recorded versions.
- Repository `supabase/migrations/`: 12 SQL files.
- Exact timestamp/version matches between repository filenames and production versions: 0.
- Exact migration-name matches: 10 of 12.

The zero timestamp matches are the CLI blocker: Supabase CLI migration reconciliation is based on version identifiers, not merely SQL intent or filename suffixes. A normal `supabase db push` from this checkout must not be used.

## Name-level comparison

Ten repository migrations have matching production migration names, but their timestamps differ:

| Repository file version | Production recorded version | Name |
|---|---|---|
| 202610220001 | 20261022201809 | save_trainee_workout_plan_atomic |
| 202610220002 | 20261022201811 | experimental_workout_rpc_compat |
| 20261026190000 | 20261026180420 | trainee_push_subscriptions |
| 202611030001 | 20261103142009 | save_coach_nutrition_builder_atomic |
| 202611120002 | 20261112162118 | top_genesis_full_trainee_report |
| 202611130001 | 20261113110113 | atomic_trainee_progress_rpc |
| 202611140001 | 20261116092918 | tighten_trainee_health_report_storage_reads |
| 20261120121455 | 20261120121649 | allow_coach_delete_published_top_genesis_reports |
| 202612020001 | 20261202145838 | allow_five_nutrition_options_per_meal |
| 202612020002 | 20261202154036 | validate_nutrition_meal_name_index |

Two repository files have no exact production migration-name match:
- `202610280001_add_cerelac_wheat.sql` — reference food seed insert.
- `202611120001_top_genesis_publications.sql` — creates the coach-approved trainee body-analysis publication table and policies. Production has related but differently named migrations; do not infer equivalence without schema/policy comparison.

Production also contains 63 migration names not represented by this 12-file repository directory. This confirms the directory is not a complete historical migration ledger for Production.

## Safe reconciliation recommendation

1. Keep the 12 historical repository files unchanged for this Auth V2 task. Do not rename them to production versions, bulk-repair versions, or replay them.
2. Do not run `supabase db push`, `supabase migration repair`, or any command that attempts to reconcile the whole historical directory against Production.
3. Keep the Auth V2 recovery SQL as a single, additive, forward-only candidate. It is already isolated at `supabase/candidate-migrations/20261208120000_trainee_password_recovery_preauth.sql`, outside the default CLI migration directory.
4. First validate that exact candidate against a dedicated disposable staging database whose starting schema is a verified snapshot of the relevant Production recovery objects. A generic test project with unrelated sandbox migrations is not an adequate substitute for this.
5. Before any hosted application, inspect the staging schema and run the full recovery E2E. Then apply only the reviewed Auth V2 migration as a single explicitly named migration operation (not a directory-wide push), and verify its recorded version and resulting schema. The Supabase migration API's single-migration operation should be used only after staging succeeds and the operator has reviewed the exact SQL.
6. Deploy the coach JWT-protected function first, then the pre-auth function with JWT verification disabled only because its own Origin, claim, feature-flag, rate-limit, and secret checks protect it. Keep the feature flag off until smoke tests pass.
7. Production activation and the final UI cutover remain a separate controlled step with backup, rollback plan, and explicit owner approval.

## Legacy recovery requests

A fresh Production aggregate preflight was performed immediately before reconciliation. It confirmed 3 pending, 4 approved, 0 processing, no attempts above 5, no live approved token, and no pending token. The seven legacy pending/approved requests were then atomically moved to `expired` under a table lock. A post-commit aggregate confirmed 7 expired requests. No identifiers or trainee PII were selected or changed.

## Validation boundaries

- This audit did not change the Production schema or migration history.
- The separate legacy-request status reconciliation described above is the only Production data change in this work.
- The local disposable Supabase recovery E2E remains green.
- Hosted staging validation, production migration, Edge Function deployment, feature activation, and PR merge are still outstanding.
