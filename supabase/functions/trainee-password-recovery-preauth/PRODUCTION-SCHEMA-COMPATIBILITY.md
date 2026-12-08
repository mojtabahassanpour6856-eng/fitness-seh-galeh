# Production schema compatibility spot-check for Auth V2

Date: 2026-12-08  
Branch: `integration/auth-v2-production-20261208`  
Production project: `qfakyudgidsumeuoqoot`

This was a read-only schema inspection. No DDL or migration-history edits were run.

## Confirmed existing objects

- `public.trainee_password_recovery_requests` exists.
- `public.trainee_body_analysis_publications` exists.
- `private.is_coach()` exists.
- `private.can_access_trainee(uuid)` exists.

The publication table already has the nine columns created by the repository's `202611120001_top_genesis_publications.sql` migration, plus the later `report_storage_path` column. Production also has a coach DELETE policy not present in that original repository migration. Therefore the unmatched repository filename is not evidence that this table needs to be created again.

The recovery table has its original columns and existing constraints. The current `token_attempts` check allows 0..10, while the Auth V2 candidate deliberately replaces it with 0..5. Its existing partial unique index covers pending/approved requests; the candidate replaces it with a stricter pending/approved/processing predicate.

## Migration safety conclusion

The recovery candidate is structurally additive and addresses existing production objects rather than creating a new recovery table. The preflight in the candidate is designed to stop if attempts exceed five or if any request is processing. The seven legacy pending/approved rows were reconciled to expired in the previously approved transaction, and the post-change aggregate was verified.

This is not authorization to apply the candidate. Hosted staging remains mandatory. Before a staging run, create or identify an isolated disposable database with the relevant production schema and no real trainee data. Do not use the existing shared test project without a separate explicit approval because it contains its own data and unrelated sandbox migrations.

## CI issue found and correction

The E2E workflow run `48131162334` reached local Supabase startup, successfully applied the disposable fixture and candidate migration, but failed before function type-checking because its deterministic host port `58340` was already occupied. This was an infrastructure port collision, not a SQL migration failure.

The workflow was updated to scan for a free local port block before configuring the disposable Supabase instance. The corrected workflow is being rerun on the secure integration branch. No hosted Supabase project was touched by this test.
