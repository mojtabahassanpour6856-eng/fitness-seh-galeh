# Auth V2 trainee password recovery — release candidate

**Status: candidate only; not approved for deployment.**

This implementation provides the Auth V2 trainee recovery flow:
1. Trainee requests recovery without signing in.
2. Coach reviews the request through the JWT-protected `trainee-password-recovery` endpoint.
3. The trainee retrieves the four-digit code only from the browser that created the request.
4. The code is valid for up to 24 hours and is stored server-side only as an HMAC verifier plus AES-256-GCM encrypted display envelope.
5. Password reset is serialized with a lease; uncertain Auth outcomes are quarantined rather than retried.

## Source layout

- `supabase/functions/trainee-password-recovery-preauth/`: unauthenticated browser-claim request/code/reset endpoint.
- `supabase/functions/trainee-password-recovery/`: coach JWT, role, and trainee-ownership checks for list/review.
- `supabase/candidate-migrations/20261208120000_trainee_password_recovery_preauth.sql`: production-aligned forward migration candidate. It is deliberately outside `supabase/migrations/` until migration-history reconciliation is complete.
- `experiments/ci/` and `experiments/trainee-password-recovery-preauth-local-e2e.test.ts`: disposable local-only fixture and full lifecycle E2E.
- `.github/workflows/preauth-recovery-local-e2e.yml`: creates an isolated local Supabase stack, applies the candidate migration locally, and tests real local GoTrue accounts.
- `tests/preauth-release-contract.test.mjs`: static contract checks tying Auth V2 UI, coach UI, Edge Functions, and migration together.

## Production compatibility findings

The production project already has:
- `private.registration_rate_limits` with RLS and no direct browser access.
- `public.consume_registration_rate_limit(text, integer, integer)`, executable by `service_role`.
- `public.trainee_password_recovery_requests` with the legacy base columns and RLS deny policies.

The production project does not yet have the pre-auth recovery columns or the five new reset RPCs. The candidate migration intentionally reuses the existing production rate limiter rather than recreating it.

The existing production `trainee-password-recovery` Edge Function is the legacy version and is not compatible with the Auth V2 browser-claim flow. The candidate coach endpoint must replace it only as part of the approved cutover. It must run with JWT verification enabled; the pre-auth endpoint must run with platform JWT verification disabled but must retain exact-Origin, claim-token, feature-flag, and rate-limit checks.

## Runtime RPCs

The candidate endpoints call these six new privileged RPCs:
- `create_trainee_password_recovery_request_no_sms`
- `record_trainee_recovery_failed_attempt_no_sms`
- `begin_or_resume_trainee_password_reset`
- `release_trainee_password_reset_lease`
- `mark_trainee_password_reset_reconciliation_required`
- `finish_trainee_password_reset`

They also use the existing production `consume_registration_rate_limit` RPC.

One other RPC found in the test project's schema (`claim_trainee_recovery_code_no_sms`) is not called by the current endpoint source and is intentionally excluded from this production candidate to avoid adding unused privileged surface area. Atomic request creation is called directly by the pre-auth endpoint and is included.

## Required server-side settings

- `RECOVERY_ALLOWED_ORIGIN`: exact production origin, no wildcard.
- `RECOVERY_NO_SMS_ENABLED`: keep `false` until the explicit activation step.
- `RECOVERY_HMAC_PEPPER_B64URL`: independent random secret, at least 32 bytes.
- `RECOVERY_ENVELOPE_KEY_B64URL`: independent random 32-byte AES-GCM key.
- Supabase URL, anon key, and service-role key supplied by the platform.

Never commit secret values or expose the service-role key to browser code.

## Hard release blockers

1. Complete the local Supabase E2E workflow and resolve every failure.
2. Reconcile this repository's existing `supabase/migrations/` timestamps with the production `supabase_migrations.schema_migrations` history. Do not run `supabase db push` until the history is reconciled.
3. Review the candidate migration against a disposable local database and then a separate staging project with disposable accounts.
4. Confirm the actual production origin, set secrets by name, and keep the feature flag disabled until cutover.
5. Deploy the coach endpoint with JWT verification enabled; deploy the pre-auth endpoint with `verify_jwt=false`.
6. Run browser tests for request, coach approval, same-browser code retrieval, 5-attempt lockout, 24-hour expiry, successful password reset, old-password rejection, and replay prevention.
7. Obtain explicit approval before any production database migration, Edge Function deployment, or feature-flag activation.

## Safety boundary

No production SQL has been applied. No production Edge Function has been deployed. No production secrets were read or changed. No main-branch merge has occurred. The release candidate is isolated on the integration branch only.
