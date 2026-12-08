# Auth V2 production release readiness

**Current status: NOT READY TO MERGE OR DEPLOY.** This branch now contains a more complete release candidate and automated validation, but there are still explicit release gates below.

## Scope and safety boundary

- Repository: `mojtabahassanpour6856-eng/fitness-seh-galeh`
- Working branch: `integration/auth-v2-production-20261208`
- PR: #266, base `main`, remains Draft.
- Production Supabase project was inspected read-only. No production schema or rows were modified.
- No Edge Function was deployed. No secret values were read or changed.
- No production or main-branch merge is authorized by this work.

## 1. Auth V2 UI and recovery adapter

The current Auth V2 bundle calls `trainee-password-recovery-preauth` with:
- `request`: phone, request_id, browser claim token.
- `code`: request_id and the same browser claim token.
- `reset`: request_id, claim token, four-digit code, new password.

The browser claim is stored in sessionStorage and remains bound to that browser tab session. The adapter removes the claim after successful reset and now persists a rotated request ID when the same tab retries after expiry.

The logged-in coach recovery panel in `index.html` has been aligned with the new model:
- Coach approves or rejects only.
- Coach is not shown the code and cannot copy it.
- The trainee retrieves the code in the browser that initiated the request.
- The UI communicates the 24-hour validity window.

The legacy trainee phone/code form is now disabled when the Auth V2 production bridge is installed, so it cannot silently fall back to the old 15-minute recovery flow.

## 2. Production database facts checked read-only

Production already contains:
- `public.trainee_password_recovery_requests` legacy base table.
- RLS enabled and explicit deny policies for `anon` and `authenticated`.
- Service-role table privileges for the recovery table.
- `private.registration_rate_limits` with RLS enabled and deny-public policy.
- `public.consume_registration_rate_limit(text, integer, integer)`, SECURITY DEFINER, empty search_path, and service_role execution.

Production does not yet contain the pre-auth columns and six recovery RPCs required by the candidate endpoints.

The production recovery table's existing attempt constraint permits up to 10 attempts. The candidate tightens this to 5 and includes a preflight guard that aborts if any existing row exceeds 5. A read-only aggregate check found no rows above that threshold. A separate preflight guard refuses to proceed if any legacy row is already in `processing`, because such a row would need manual reconciliation.

The production one-open-request unique index currently excludes `processing`. The candidate replaces it with a predicate including `pending`, `approved`, and `processing`, so a reset in flight continues to block a second request.

## 3. Migration candidate

Candidate path:
`supabase/candidate-migrations/20261208120000_trainee_password_recovery_preauth.sql`

This is intentionally not in `supabase/migrations/` yet.

It adds:
- encrypted code envelope;
- browser claim hash and expiry;
- keyed IP/phone hashes;
- reset attempt ID, lease, start/recovery timestamps, and durable unknown-outcome marker;
- five SECURITY DEFINER RPCs with empty search_path;
- explicit revokes from PUBLIC/anon/authenticated and grants to service_role;
- claim expiry index and unique open-request index including processing.

It does not recreate the production rate limiter. It includes the atomic request-creation RPC called by the pre-auth endpoint. It excludes only `claim_trainee_recovery_code_no_sms`, which the current endpoint source does not call.

### Why it is not in the normal migrations folder yet

The repository's existing selected migration files and the production project's recorded migration versions are not timestamp-aligned. Supabase CLI compares local migration filenames with `supabase_migrations.schema_migrations`; pushing before reconciling that history could attempt unrelated historical migrations. Therefore the candidate is held outside the CLI's default migration directory. This is a release safety gate, not a missing code file.

## 4. Edge Function compatibility

The production function currently deployed as `trainee-password-recovery` is legacy version 9. It:
- permits wildcard CORS;
- does not require JWT for trainee request/reset actions;
- returns the recovery code to the coach;
- uses a 15-minute code lifetime;
- does not implement browser-bound claim tokens or ambiguous Auth outcome quarantine.

It cannot serve the Auth V2 recovery contract.

The branch now includes a replacement candidate:
- `supabase/functions/trainee-password-recovery/index.ts`: coach list/review with JWT validation, coach-role check, trainee ownership check, and no code disclosure.
- `supabase/functions/trainee-password-recovery-preauth/index.ts`: exact-Origin pre-auth endpoint with feature flag, browser claim, HMAC/AES-GCM protection, rate limits, and no-JWT request/code/reset.
- Both endpoints use the fail-closed reset orchestration helper.

Required deployment settings:
- coach endpoint: `verify_jwt=true`;
- pre-auth endpoint: `verify_jwt=false`, because the browser is not signed in at request time. This is safe only with the endpoint's own Origin, claim, feature-flag, rate-limit, and secret checks.

## 5. Automated tests added

- Existing unit tests cover six reset orchestration outcomes.
- Static release-contract test checks the UI/endpoint/schema integration.
- Local Supabase E2E workflow creates disposable Auth users and tests:
  - pre-auth request without JWT;
  - equal generic responses for known and unknown phone numbers;
  - coach JWT requirement and cross-coach isolation;
  - coach approval without code disclosure;
  - same-browser claim-only code retrieval;
  - successful password reset against local GoTrue;
  - old password rejected and new password accepted;
  - replay prevention;
  - five-attempt lockout;
  - code and claim expiry.

The local Supabase E2E workflow completed successfully on PR head `a4f06c649da9e00caee1d527caa2b3a148414310` (run `48127146164`, job `147693118426`). It applied the candidate migration to a disposable local Supabase instance, type-checked both functions, and passed the full no-JWT request/code/reset lifecycle against local GoTrue. The log explicitly reports: `PASS: pre-auth no-JWT request/code/reset, account-enumeration response, browser claim isolation, coach JWT/ownership, code secrecy, real GoTrue reset, replay block, five-attempt lockout, and claim expiry.` The six reset-orchestration unit tests also passed. This run did not touch either hosted Supabase project.

## 6. Release gates still outstanding

1. All new GitHub Actions checks must finish green on the latest PR head.
2. Run the local E2E workflow successfully and retain its logs.
3. **Reconcile the repository migration history with production before moving the candidate into `supabase/migrations/`.** A fresh read-only comparison found 12 migration files in the repository's `supabase/migrations/` directory versus 73 recorded production migration versions, with zero exact version matches. A normal `supabase db push` from this repository state is therefore unsafe: it may treat the repository migrations as unapplied and attempt unrelated/duplicate DDL. Do not run `db push`, `migration repair`, or apply any migration to Production as part of this work. Prepare and review a deliberate baseline/forward-migration strategy first.
4. Validate the migration against a separate staging project with disposable accounts; do not use real student accounts.
5. Confirm the production origin and configure secrets by name only.
6. Deploy coach endpoint first with JWT verification on, then deploy pre-auth endpoint with JWT verification off and feature flag still false.
7. Verify coach list/review and Auth V2 browser flow in staging, including password reset and login with the new password.
8. Only after all gates pass, request explicit approval for production migration, function deployment, and feature activation.

## 7. Cutover outline (not executed)

1. Take/verify a recoverable production backup.
2. Apply the reviewed migration only after migration-history reconciliation.
3. Set the required server-side secrets; keep `RECOVERY_NO_SMS_ENABLED=false`.
4. Deploy the JWT-protected coach endpoint.
5. Deploy the pre-auth endpoint with `verify_jwt=false`.
6. Smoke-test endpoints with disposable staging accounts.
7. Set `RECOVERY_NO_SMS_ENABLED=true` only after approval.
8. Run the controlled 1–3 trainee production pilot only after explicit approval, with coach supervision and rollback plan.

No step in this outline has been executed against production.
