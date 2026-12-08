import assert from 'node:assert/strict';
import fs from 'node:fs';

const preauth = fs.readFileSync('supabase/functions/trainee-password-recovery-preauth/index.ts', 'utf8');
const coach = fs.readFileSync('supabase/functions/trainee-password-recovery/index.ts', 'utf8');
const migration = fs.readFileSync('supabase/candidate-migrations/20261208120000_trainee_password_recovery_preauth.sql', 'utf8');
const legacyReconciliation = fs.readFileSync('supabase/candidate-migrations/20261208_manual_legacy_recovery_reconciliation.sql', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const bundle = fs.readFileSync('auth-v2/dist/assets/auth-v2.js', 'utf8');

for (const secret of [
  'RECOVERY_ALLOWED_ORIGIN',
  'RECOVERY_NO_SMS_ENABLED',
  'RECOVERY_HMAC_PEPPER_B64URL',
  'RECOVERY_ENVELOPE_KEY_B64URL',
]) assert.ok(preauth.includes(secret), 'pre-auth endpoint must enforce ' + secret);

assert.ok(preauth.includes('origin !== allowedOrigin'), 'pre-auth endpoint must enforce exact origin');
assert.ok(preauth.includes('genericRequestResponse'), 'pre-auth request response must be enumeration-resistant');
assert.ok(preauth.includes('consume_registration_rate_limit'), 'pre-auth endpoint must use the existing rate limiter');
assert.ok(preauth.includes('create_trainee_password_recovery_request_no_sms'), 'pre-auth endpoint must use atomic request creation');
assert.ok(preauth.includes('record_trainee_recovery_failed_attempt_no_sms'), 'wrong-code attempts must be recorded atomically');
assert.ok(preauth.includes('runPasswordResetAttempt'), 'pre-auth reset must use fail-closed orchestration');

assert.ok(coach.includes('Authorization'), 'coach endpoint must require Authorization');
assert.ok(coach.includes('auth.getUser()'), 'coach endpoint must validate the Supabase JWT');
assert.ok(coach.includes('profile?.role !== "coach"'), 'coach endpoint must enforce coach role');
assert.ok(coach.includes('linked.coach_user_id !== userId'), 'coach endpoint must enforce trainee ownership');
assert.ok(!coach.includes('recovery_code'), 'coach endpoint must never return the recovery code');
assert.ok(!/action === "request"|action === "code"|action === "reset"/.test(coach),
  'coach endpoint must not retain legacy trainee request/code/reset actions');

const coachUiStart = html.indexOf('function addCoachRecovery()');
const coachUiEnd = html.indexOf('function isCoach()', coachUiStart);
assert.ok(coachUiStart >= 0 && coachUiEnd > coachUiStart, 'coach recovery UI block must exist');
const coachUi = html.slice(coachUiStart, coachUiEnd);
assert.ok(coachUi.includes('کد به مربی نمایش داده نمی‌شود'), 'coach UI must explain that code is not shown to coach');
assert.ok(!coachUi.includes('data.recovery_code'), 'coach UI must not render a recovery code');
assert.ok(!coachUi.includes('sehRecoveryCopyDetails'), 'coach UI must not offer code copying');

const traineeUiStart = html.indexOf('function addStudentRecovery()');
const traineeUiEnd = html.indexOf('function addCoachRecovery()', traineeUiStart);
assert.ok(traineeUiStart >= 0 && traineeUiEnd > traineeUiStart, 'legacy trainee recovery block must exist');
assert.ok(html.slice(traineeUiStart, traineeUiEnd).includes('window.__sehAuthV2ProductionBridgeInstalled'),
  'legacy trainee recovery must be disabled when Auth V2 bridge is installed');

assert.ok(bundle.includes('trainee-password-recovery-preauth'), 'Auth V2 UI must call the pre-auth endpoint');
assert.ok(bundle.includes('claim_token'), 'Auth V2 UI must retain the browser claim token');
assert.ok(bundle.includes('seh_trainee_recovery_claim_v1'), 'Auth V2 UI must scope claim state to the current browser session');

for (const field of [
  'code_envelope', 'reset_attempt_id', 'reset_lease_until', 'reset_started_at',
  'reset_recovery_until', 'reset_reconciliation_required', 'claim_token_hash',
  'claim_expires_at', 'request_ip_hash', 'request_phone_hash',
]) assert.ok(migration.includes(field), 'candidate migration must include ' + field);

for (const rpc of [
  'create_trainee_password_recovery_request_no_sms',
  'record_trainee_recovery_failed_attempt_no_sms',
  'begin_or_resume_trainee_password_reset',
  'release_trainee_password_reset_lease',
  'mark_trainee_password_reset_reconciliation_required',
  'finish_trainee_password_reset',
]) assert.ok(migration.includes('function public.' + rpc), 'candidate migration must define ' + rpc);

assert.ok(legacyReconciliation.includes('lock table public.trainee_password_recovery_requests in share row exclusive mode'),
  'legacy request cutover must lock the table against concurrent writes');
assert.ok(legacyReconciliation.includes('pending_count <> 3') && legacyReconciliation.includes('approved_count <> 4'),
  'legacy request cutover must fail closed if the inspected request counts change');
assert.ok(legacyReconciliation.includes('live_approved_tokens <> 0') && legacyReconciliation.includes('pending_with_token <> 0'),
  'legacy request cutover must never expire a live recovery token');
assert.match(legacyReconciliation.trim(), /rollback;$/i,
  'legacy request cutover candidate must roll back by default');
assert.ok(!/\\bcommit\\s*;/i.test(legacyReconciliation),
  'legacy request cutover candidate must not commit automatically');

assert.ok(migration.includes('legacy open requests lack browser claim credentials'),
  'candidate migration must stop safely when legacy open requests cannot be bound to a browser claim');
assert.ok(migration.includes('revoke all on function'), 'candidate migration must explicitly revoke browser/public execution');
assert.ok(migration.includes('grant execute on function'), 'candidate migration must explicitly grant service_role execution');
assert.ok(!/create\s+or\s+replace\s+function\s+public\.consume_registration_rate_limit/i.test(migration),
  'candidate migration must not recreate the production rate limiter');

console.log('PASS: Auth V2 recovery adapter, browser-bound claim, coach-only review, code secrecy, fail-closed RPC contract, and production-aligned candidate migration.');
