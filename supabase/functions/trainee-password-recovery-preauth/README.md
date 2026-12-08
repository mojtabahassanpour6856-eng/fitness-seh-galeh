# Trainee password recovery pre-auth candidate

**Status: source-only candidate; not approved for deployment.**

This directory versions the no-SMS pre-authentication recovery implementation retrieved from the isolated Supabase test project. It is intentionally not wired into the production app and must not be deployed by CI.

## Included
- `index.ts`: pre-auth request, approved-code retrieval, and password reset endpoint.
- `reset-attempt.ts`: dependency-injected reset orchestration with fail-closed handling for ambiguous Auth outcomes.

## Required server-side secrets / settings
- `RECOVERY_ALLOWED_ORIGIN`: exact production origin; no wildcard.
- `RECOVERY_NO_SMS_ENABLED`: must remain `false` until explicitly approved.
- `RECOVERY_HMAC_PEPPER_B64URL`: independent high-entropy key (at least 32 bytes).
- `RECOVERY_ENVELOPE_KEY_B64URL`: independent 32-byte AES-GCM key.
- Supabase URL, anon key, and service-role key supplied by the platform.

Never commit secrets or expose the service-role key to the browser.

## Blocking items before deployment
1. Reconstruct and review the complete database migration history for the pre-auth flow, including table constraints, RPC definitions, grants, and RLS.
2. Add deterministic automated tests for request enumeration resistance, request claiming, coach approval, code retrieval, wrong-code lockout, expiry, replay, concurrent reset, and ambiguous Auth provider outcomes.
3. Confirm coach `list/review` remains JWT-protected and that the current coach UI issues compatible approval records.
4. Review CORS, origin handling, rate-limit behavior, and all secrets in a dedicated test project.
5. Verify the Auth V2 UI adapter request/response contract against this endpoint.
6. Deploy only to an isolated test project, then run end-to-end tests using disposable accounts.
7. Production rollout requires a separate explicit approval. No production database or function changes are authorized by this source addition.

## Important compatibility note
This endpoint expects the pre-auth schema and RPCs present in the isolated test project. It is not compatible with the older production recovery schema as-is.
