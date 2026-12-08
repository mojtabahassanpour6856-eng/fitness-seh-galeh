# Pre-auth trainee password recovery — migration and security audit

**Audit scope:** isolated Supabase test project only. No production database, production Edge Function, or student records were changed or queried for row data.

**Disposition: NOT READY FOR PRODUCTION.** This document records the schema contract and deployment blockers. It is not a migration and must not be applied.

## 1. Migration lineage observed in the isolated project

The test project's migration history contains these recovery migrations:

- `20261124185442_no_sms_recovery_atomic_candidates`
- `20261124185445_recovery_auth_ambiguity_fail_closed`
- `20261124185448_pre_auth_recovery_claims`
- `20261126161950_atomic_pre_auth_recovery_request_20261126180000`

The history API returns migration versions/names, not their SQL source. The repository currently has no matching migration SQL files. Therefore the exact historical SQL cannot be represented as a verified replayable migration merely by copying live catalog state.

## 2. Current schema contract observed in the isolated project

### `public.trainee_password_recovery_requests`

Legacy columns retained:
- `id uuid` primary key, generated UUID
- `trainee_id uuid NOT NULL` → `public.trainees(id) ON DELETE CASCADE`
- `phone_normalized text NOT NULL`
- `status text NOT NULL DEFAULT 'pending'`
- `requested_at timestamptz NOT NULL DEFAULT now()`
- `reviewed_at timestamptz`, `reviewed_by uuid` → `auth.users(id)`
- `token_hash text`, `token_expires_at timestamptz`
- `token_attempts smallint NOT NULL DEFAULT 0`
- `completed_at timestamptz`
- `updated_at timestamptz NOT NULL DEFAULT now()`

Pre-auth additions observed:
- `code_envelope text`
- `reset_attempt_id uuid`
- `reset_lease_until timestamptz`
- `reset_started_at timestamptz`
- `reset_recovery_until timestamptz`
- `reset_reconciliation_required boolean NOT NULL DEFAULT false`
- `claim_token_hash text`
- `claim_expires_at timestamptz`
- `request_ip_hash text`
- `request_phone_hash text`

Constraints observed:
- phone format `+989#########`
- allowed states: pending, approved, processing, rejected, completed, expired
- state/token consistency check
- token attempts range 0..5
- claim token hash format (43..128 base64url chars)
- IP and phone hashes are 64 lowercase hex chars
- foreign keys to trainees and auth.users

Indexes observed:
- primary key on id
- reviewed_by index
- status + requested_at DESC index
- claim expiry partial index when claim_token_hash is not null
- unique one-open-request-per-trainee partial index for pending, approved, processing

### `private.registration_rate_limits`

- `key_hash text PRIMARY KEY`
- `window_started_at timestamptz NOT NULL`
- `request_count integer NOT NULL CHECK (request_count >= 1)`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- key_hash must be 64 lowercase hex chars

RLS is enabled on both tables. Policies deny all direct anon/authenticated access. The rate-limit table has no anon/authenticated table grants. The recovery table grants are limited to postgres and service_role.

## 3. RPC contract and privilege audit

The following eight SECURITY DEFINER RPCs exist in the test project. All are owned by postgres, set an empty search_path, and are executable only by postgres/service_role (no anon/authenticated EXECUTE grants observed):

1. `consume_registration_rate_limit(text, integer, integer)`
2. `create_trainee_password_recovery_request_no_sms(uuid, uuid, text, text, timestamptz, text, text)`
3. `record_trainee_recovery_failed_attempt_no_sms(uuid, text)`
4. `begin_or_resume_trainee_password_reset(uuid, text, uuid, integer)`
5. `release_trainee_password_reset_lease(uuid, uuid)`
6. `mark_trainee_password_reset_reconciliation_required(uuid, uuid)`
7. `finish_trainee_password_reset(uuid, uuid, text)`
8. `claim_trainee_recovery_code_no_sms(uuid, text)`

The eighth function is present in the live schema in addition to the seven previously identified RPCs. It must be included in a complete dependency audit even though the current pre-auth Edge Function source does not call it directly.

The SECURITY DEFINER functions use schema-qualified object references and `SET search_path TO ''`. Preserve explicit privilege revocations/grants in any future migration; do not rely on PostgreSQL's default PUBLIC EXECUTE privilege.

## 4. Edge Function contract observed

### Pre-auth endpoint
- slug: `trainee-password-recovery-preauth`
- test project version: 7
- `verify_jwt=false`
- only accepts the exact configured `RECOVERY_ALLOWED_ORIGIN`
- requires `RECOVERY_NO_SMS_ENABLED=true`
- uses server-side HMAC pepper and AES-256-GCM envelope key
- uses a generic 202 response for account lookup outcomes to reduce enumeration
- normalizes Iranian mobile numbers and fails closed unless exactly one active trainee with an Auth user matches
- uses IP/phone rate limits and one-time claim tokens
- supports `request`, `code`, and `reset` actions
- the claim token is checked on code retrieval and reset; the stored value is a hash
- approved recovery code is encrypted at rest and expires after 24 hours
- reset is serialized with a lease; ambiguous Auth outcomes are quarantined instead of retried

### Coach review endpoint
- slug: `trainee-password-recovery`
- test project version: 18
- `verify_jwt=true`
- coach list/review requires a valid user JWT and coach-role / trainee ownership checks
- coach approval stores only a verifier and encrypted code envelope; source explicitly avoids returning/logging the code to the coach

The pre-auth function is intentionally public at the platform JWT layer, so the origin check, feature flag, claim token, rate limits, and server-side secrets are security-critical. CORS is not authentication. The flag must remain disabled until end-to-end tests and independent review pass.

## 5. Required server-side settings (names only; no secret values inspected)

- `RECOVERY_ALLOWED_ORIGIN`
- `RECOVERY_NO_SMS_ENABLED` (must be false until explicit rollout approval)
- `RECOVERY_HMAC_PEPPER_B64URL` (minimum 32 random bytes)
- `RECOVERY_ENVELOPE_KEY_B64URL` (exactly 32 random bytes)
- Supabase-provided URL, anon key, and service-role key

Never put any of these values in Git, browser code, logs, or the migration.

## 6. Production compatibility blockers

The production project previously inspected has only the older recovery schema and legacy Edge Function version 9. It does not have the pre-auth Edge Function or the pre-auth columns/RPCs/migrations listed above. Do not deploy the new pre-auth Edge Function or switch its UI adapter to production until all of the following are complete:

1. Recover the exact four original SQL migration files (or author a reviewed, clean forward migration after reconstructing the full schema contract). The migration history list alone is not SQL source.
2. Review every RPC body, dependency, constraint, index, RLS policy, table grant, and function grant in a reproducible migration.
3. Add automated tests for coach JWT authorization, coach-to-trainee ownership, duplicate phone ambiguity, duplicate open requests, request enumeration, request/claim replay, expiry, code attempt lockout, rate limits, claim invalidation, concurrency, and reset reconciliation.
4. Confirm the AI Studio Auth V2 adapter's request/poll/code/reset contract against the current endpoint. The minified bundle is not a substitute for source-level adapter tests.
5. Validate CORS with the actual deployed origin and verify required secrets exist by name only. Do not read or print secret values.
6. Deploy first to an isolated project with disposable accounts and test end-to-end before any production approval.

## 7. Safety boundary

This audit is documentation only. No SQL was applied. No migration was applied to either Supabase project. No Edge Function was deployed. No secret values were read. No production or student data was changed.
