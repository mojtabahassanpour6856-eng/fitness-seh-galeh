-- RELEASE CANDIDATE ONLY.
-- Forward migration for the production recovery table inspected on 2026-12-08.
-- Do not apply until PR review, local E2E, staging E2E, and explicit release approval.
-- The production project already has private.registration_rate_limits and
-- public.consume_registration_rate_limit(text, integer, integer); this migration
-- intentionally does not recreate or alter those existing shared components.

begin;

-- Fail before DDL if legacy data cannot satisfy the tightened five-attempt rule,
-- or if an old processing row exists without the new lease/reconciliation fields.
do $preflight$
begin
  if exists (
    select 1 from public.trainee_password_recovery_requests
    where token_attempts > 5
  ) then
    raise exception 'recovery migration blocked: token_attempts contains values above 5';
  end if;

  if exists (
    select 1 from public.trainee_password_recovery_requests
    where status = 'processing'
  ) then
    raise exception 'recovery migration blocked: existing processing requests require manual reconciliation';
  end if;
end;
$preflight$;

alter table public.trainee_password_recovery_requests
  add column if not exists code_envelope text,
  add column if not exists reset_attempt_id uuid,
  add column if not exists reset_lease_until timestamptz,
  add column if not exists reset_started_at timestamptz,
  add column if not exists reset_recovery_until timestamptz,
  add column if not exists reset_reconciliation_required boolean not null default false,
  add column if not exists claim_token_hash text,
  add column if not exists claim_expires_at timestamptz,
  add column if not exists request_ip_hash text,
  add column if not exists request_phone_hash text;

alter table public.trainee_password_recovery_requests
  drop constraint if exists trainee_password_recovery_requests_token_attempts_check,
  add constraint trainee_password_recovery_requests_token_attempts_check
    check (token_attempts >= 0 and token_attempts <= 5);

do $constraints$
begin
  if not exists (select 1 from pg_constraint where conname = 'trainee_password_recovery_claim_hash_format'
                 and conrelid = 'public.trainee_password_recovery_requests'::regclass) then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_claim_hash_format
      check (claim_token_hash is null or claim_token_hash ~ '^[A-Za-z0-9_-]{43,128}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'trainee_password_recovery_ip_hash_format'
                 and conrelid = 'public.trainee_password_recovery_requests'::regclass) then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_ip_hash_format
      check (request_ip_hash is null or request_ip_hash ~ '^[0-9a-f]{64}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'trainee_password_recovery_phone_hash_format'
                 and conrelid = 'public.trainee_password_recovery_requests'::regclass) then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_phone_hash_format
      check (request_phone_hash is null or request_phone_hash ~ '^[0-9a-f]{64}$');
  end if;
end;
$constraints$;

comment on column public.trainee_password_recovery_requests.code_envelope is
  'AES-256-GCM envelope for displaying the approved recovery code only to its browser-claim holder; never expose to coach or logs.';
comment on column public.trainee_password_recovery_requests.reset_reconciliation_required is
  'Fail-closed marker: Auth password update may have been dispatched with unknown outcome; automated retries are prohibited.';
comment on column public.trainee_password_recovery_requests.claim_token_hash is
  'HMAC hash of a high-entropy browser-held claim capability; never store the raw token.';
comment on column public.trainee_password_recovery_requests.claim_expires_at is
  'Expiry of browser claim capability, independently enforced with recovery-code expiry.';
comment on column public.trainee_password_recovery_requests.request_ip_hash is
  'Keyed digest for pre-auth IP throttling; never store raw IP address.';
comment on column public.trainee_password_recovery_requests.request_phone_hash is
  'Keyed digest for pre-auth phone throttling; never store raw phone number.';

-- A processing request must continue to block a second request for the same trainee.
drop index if exists public.trainee_password_recovery_one_open_request_per_trainee;
create unique index trainee_password_recovery_one_open_request_per_trainee
  on public.trainee_password_recovery_requests (trainee_id)
  where status in ('pending', 'approved', 'processing');

create index if not exists trainee_password_recovery_claim_expiry_idx
  on public.trainee_password_recovery_requests (claim_expires_at)
  where claim_token_hash is not null;

create or replace function public.create_trainee_password_recovery_request_no_sms(
  p_request_id uuid,
  p_trainee_id uuid,
  p_phone_normalized text,
  p_claim_token_hash text,
  p_claim_expires_at timestamptz,
  p_request_ip_hash text,
  p_request_phone_hash text
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_request public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_trainee_id is null or p_phone_normalized is null
     or p_claim_token_hash is null or p_request_ip_hash is null
     or p_request_phone_hash is null or p_claim_expires_at is null then
    return 'invalid';
  end if;
  if p_phone_normalized !~ '^\\+989[0-9]{9}
  p_request_id uuid,
  p_expected_verifier text
) returns table(attempts smallint, new_status text)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return query
  update public.trainee_password_recovery_requests r
     set token_attempts = least(r.token_attempts + 1, 5)::smallint,
         status = case when r.token_attempts + 1 >= 5 then 'expired' else r.status end,
         token_hash = case when r.token_attempts + 1 >= 5 then null else r.token_hash end,
         token_expires_at = case when r.token_attempts + 1 >= 5 then null else r.token_expires_at end,
         code_envelope = case when r.token_attempts + 1 >= 5 then null else r.code_envelope end,
         updated_at = pg_catalog.now()
   where r.id = p_request_id
     and r.status = 'approved'
     and r.token_hash = p_expected_verifier
     and r.token_expires_at > pg_catalog.now()
     and r.token_attempts < 5
  returning r.token_attempts, r.status;
end;
$function$;

create or replace function public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer default 120
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_attempt_id is null
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 300 then
    raise exception 'invalid reset lease parameters';
  end if;

  select * into r
    from public.trainee_password_recovery_requests
   where id = p_request_id
   for update;

  if not found
     or r.token_hash is distinct from p_expected_verifier
     or r.token_attempts >= 5 then
    return 'invalid';
  end if;

  if r.reset_reconciliation_required then
    return 'blocked_unknown_outcome';
  end if;

  if r.status = 'approved' then
    if r.token_expires_at is null or r.token_expires_at <= pg_catalog.now() then
      update public.trainee_password_recovery_requests
         set status = 'expired', token_hash = null, token_expires_at = null,
             code_envelope = null, updated_at = pg_catalog.now()
       where id = p_request_id;
      return 'expired';
    end if;

    update public.trainee_password_recovery_requests
       set status = 'processing',
           reset_started_at = pg_catalog.now(),
           reset_recovery_until = pg_catalog.now() + interval '24 hours',
           reset_attempt_id = p_attempt_id,
           reset_lease_until = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
           updated_at = pg_catalog.now()
     where id = p_request_id;
    return 'acquired';
  end if;

  if r.status = 'processing' then
    if r.reset_lease_until is not null and r.reset_lease_until > pg_catalog.now() then
      return 'busy';
    end if;

    -- An expired lease is ambiguous: the remote Auth request may still be executing.
    update public.trainee_password_recovery_requests
       set reset_reconciliation_required = true,
           reset_lease_until = null,
           updated_at = pg_catalog.now()
     where id = p_request_id
       and status = 'processing'
       and reset_attempt_id is not distinct from r.reset_attempt_id;
    return 'blocked_unknown_outcome';
  end if;

  return 'invalid';
end;
$function$;

create or replace function public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  released_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then 'approved'
           else 'expired'
         end,
         token_hash = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_hash
           else null
         end,
         token_expires_at = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_expires_at
           else null
         end,
         code_envelope = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then code_envelope
           else null
         end,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
  returning id into released_id;
  return released_id is not null;
end;
$function$;

create or replace function public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  marked_id uuid;
begin
  update public.trainee_password_recovery_requests
     set reset_reconciliation_required = true,
         reset_lease_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_reconciliation_required = false
  returning id into marked_id;
  return marked_id is not null;
end;
$function$;

create or replace function public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  finished_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = 'completed',
         completed_at = pg_catalog.now(),
         token_hash = null,
         token_expires_at = null,
         code_envelope = null,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         reset_reconciliation_required = false,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
     and token_hash = p_expected_verifier
  returning id into finished_id;
  return finished_id is not null;
end;
$function$;

-- Explicitly remove default/browser execution; service_role is the only runtime caller.
revoke all on function public.create_trainee_password_recovery_request_no_sms(uuid, uuid, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_trainee_password_reset_lease(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_trainee_password_reset(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.create_trainee_password_recovery_request_no_sms(uuid, uuid, text, text, timestamptz, text, text) to service_role;
grant execute on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) to service_role;
grant execute on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) to service_role;
grant execute on function public.release_trainee_password_reset_lease(uuid, uuid) to service_role;
grant execute on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) to service_role;
grant execute on function public.finish_trainee_password_reset(uuid, uuid, text) to service_role;

commit;
 then return 'invalid'; end if;
  if p_claim_token_hash !~ '^[A-Za-z0-9_-]{43}
  p_request_id uuid,
  p_expected_verifier text
) returns table(attempts smallint, new_status text)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return query
  update public.trainee_password_recovery_requests r
     set token_attempts = least(r.token_attempts + 1, 5)::smallint,
         status = case when r.token_attempts + 1 >= 5 then 'expired' else r.status end,
         token_hash = case when r.token_attempts + 1 >= 5 then null else r.token_hash end,
         token_expires_at = case when r.token_attempts + 1 >= 5 then null else r.token_expires_at end,
         code_envelope = case when r.token_attempts + 1 >= 5 then null else r.code_envelope end,
         updated_at = pg_catalog.now()
   where r.id = p_request_id
     and r.status = 'approved'
     and r.token_hash = p_expected_verifier
     and r.token_expires_at > pg_catalog.now()
     and r.token_attempts < 5
  returning r.token_attempts, r.status;
end;
$function$;

create or replace function public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer default 120
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_attempt_id is null
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 300 then
    raise exception 'invalid reset lease parameters';
  end if;

  select * into r
    from public.trainee_password_recovery_requests
   where id = p_request_id
   for update;

  if not found
     or r.token_hash is distinct from p_expected_verifier
     or r.token_attempts >= 5 then
    return 'invalid';
  end if;

  if r.reset_reconciliation_required then
    return 'blocked_unknown_outcome';
  end if;

  if r.status = 'approved' then
    if r.token_expires_at is null or r.token_expires_at <= pg_catalog.now() then
      update public.trainee_password_recovery_requests
         set status = 'expired', token_hash = null, token_expires_at = null,
             code_envelope = null, updated_at = pg_catalog.now()
       where id = p_request_id;
      return 'expired';
    end if;

    update public.trainee_password_recovery_requests
       set status = 'processing',
           reset_started_at = pg_catalog.now(),
           reset_recovery_until = pg_catalog.now() + interval '24 hours',
           reset_attempt_id = p_attempt_id,
           reset_lease_until = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
           updated_at = pg_catalog.now()
     where id = p_request_id;
    return 'acquired';
  end if;

  if r.status = 'processing' then
    if r.reset_lease_until is not null and r.reset_lease_until > pg_catalog.now() then
      return 'busy';
    end if;

    -- An expired lease is ambiguous: the remote Auth request may still be executing.
    update public.trainee_password_recovery_requests
       set reset_reconciliation_required = true,
           reset_lease_until = null,
           updated_at = pg_catalog.now()
     where id = p_request_id
       and status = 'processing'
       and reset_attempt_id is not distinct from r.reset_attempt_id;
    return 'blocked_unknown_outcome';
  end if;

  return 'invalid';
end;
$function$;

create or replace function public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  released_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then 'approved'
           else 'expired'
         end,
         token_hash = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_hash
           else null
         end,
         token_expires_at = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_expires_at
           else null
         end,
         code_envelope = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then code_envelope
           else null
         end,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
  returning id into released_id;
  return released_id is not null;
end;
$function$;

create or replace function public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  marked_id uuid;
begin
  update public.trainee_password_recovery_requests
     set reset_reconciliation_required = true,
         reset_lease_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_reconciliation_required = false
  returning id into marked_id;
  return marked_id is not null;
end;
$function$;

create or replace function public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  finished_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = 'completed',
         completed_at = pg_catalog.now(),
         token_hash = null,
         token_expires_at = null,
         code_envelope = null,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         reset_reconciliation_required = false,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
     and token_hash = p_expected_verifier
  returning id into finished_id;
  return finished_id is not null;
end;
$function$;

-- Explicitly remove default/browser execution; service_role is the only runtime caller.
revoke all on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_trainee_password_reset_lease(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_trainee_password_reset(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) to service_role;
grant execute on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) to service_role;
grant execute on function public.release_trainee_password_reset_lease(uuid, uuid) to service_role;
grant execute on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) to service_role;
grant execute on function public.finish_trainee_password_reset(uuid, uuid, text) to service_role;

commit;
 then return 'invalid'; end if;
  if p_request_ip_hash !~ '^[0-9a-f]{64}
  p_request_id uuid,
  p_expected_verifier text
) returns table(attempts smallint, new_status text)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return query
  update public.trainee_password_recovery_requests r
     set token_attempts = least(r.token_attempts + 1, 5)::smallint,
         status = case when r.token_attempts + 1 >= 5 then 'expired' else r.status end,
         token_hash = case when r.token_attempts + 1 >= 5 then null else r.token_hash end,
         token_expires_at = case when r.token_attempts + 1 >= 5 then null else r.token_expires_at end,
         code_envelope = case when r.token_attempts + 1 >= 5 then null else r.code_envelope end,
         updated_at = pg_catalog.now()
   where r.id = p_request_id
     and r.status = 'approved'
     and r.token_hash = p_expected_verifier
     and r.token_expires_at > pg_catalog.now()
     and r.token_attempts < 5
  returning r.token_attempts, r.status;
end;
$function$;

create or replace function public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer default 120
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_attempt_id is null
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 300 then
    raise exception 'invalid reset lease parameters';
  end if;

  select * into r
    from public.trainee_password_recovery_requests
   where id = p_request_id
   for update;

  if not found
     or r.token_hash is distinct from p_expected_verifier
     or r.token_attempts >= 5 then
    return 'invalid';
  end if;

  if r.reset_reconciliation_required then
    return 'blocked_unknown_outcome';
  end if;

  if r.status = 'approved' then
    if r.token_expires_at is null or r.token_expires_at <= pg_catalog.now() then
      update public.trainee_password_recovery_requests
         set status = 'expired', token_hash = null, token_expires_at = null,
             code_envelope = null, updated_at = pg_catalog.now()
       where id = p_request_id;
      return 'expired';
    end if;

    update public.trainee_password_recovery_requests
       set status = 'processing',
           reset_started_at = pg_catalog.now(),
           reset_recovery_until = pg_catalog.now() + interval '24 hours',
           reset_attempt_id = p_attempt_id,
           reset_lease_until = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
           updated_at = pg_catalog.now()
     where id = p_request_id;
    return 'acquired';
  end if;

  if r.status = 'processing' then
    if r.reset_lease_until is not null and r.reset_lease_until > pg_catalog.now() then
      return 'busy';
    end if;

    -- An expired lease is ambiguous: the remote Auth request may still be executing.
    update public.trainee_password_recovery_requests
       set reset_reconciliation_required = true,
           reset_lease_until = null,
           updated_at = pg_catalog.now()
     where id = p_request_id
       and status = 'processing'
       and reset_attempt_id is not distinct from r.reset_attempt_id;
    return 'blocked_unknown_outcome';
  end if;

  return 'invalid';
end;
$function$;

create or replace function public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  released_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then 'approved'
           else 'expired'
         end,
         token_hash = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_hash
           else null
         end,
         token_expires_at = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_expires_at
           else null
         end,
         code_envelope = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then code_envelope
           else null
         end,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
  returning id into released_id;
  return released_id is not null;
end;
$function$;

create or replace function public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  marked_id uuid;
begin
  update public.trainee_password_recovery_requests
     set reset_reconciliation_required = true,
         reset_lease_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_reconciliation_required = false
  returning id into marked_id;
  return marked_id is not null;
end;
$function$;

create or replace function public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  finished_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = 'completed',
         completed_at = pg_catalog.now(),
         token_hash = null,
         token_expires_at = null,
         code_envelope = null,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         reset_reconciliation_required = false,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
     and token_hash = p_expected_verifier
  returning id into finished_id;
  return finished_id is not null;
end;
$function$;

-- Explicitly remove default/browser execution; service_role is the only runtime caller.
revoke all on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_trainee_password_reset_lease(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_trainee_password_reset(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) to service_role;
grant execute on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) to service_role;
grant execute on function public.release_trainee_password_reset_lease(uuid, uuid) to service_role;
grant execute on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) to service_role;
grant execute on function public.finish_trainee_password_reset(uuid, uuid, text) to service_role;

commit;
 then return 'invalid'; end if;
  if p_request_phone_hash !~ '^[0-9a-f]{64}
  p_request_id uuid,
  p_expected_verifier text
) returns table(attempts smallint, new_status text)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return query
  update public.trainee_password_recovery_requests r
     set token_attempts = least(r.token_attempts + 1, 5)::smallint,
         status = case when r.token_attempts + 1 >= 5 then 'expired' else r.status end,
         token_hash = case when r.token_attempts + 1 >= 5 then null else r.token_hash end,
         token_expires_at = case when r.token_attempts + 1 >= 5 then null else r.token_expires_at end,
         code_envelope = case when r.token_attempts + 1 >= 5 then null else r.code_envelope end,
         updated_at = pg_catalog.now()
   where r.id = p_request_id
     and r.status = 'approved'
     and r.token_hash = p_expected_verifier
     and r.token_expires_at > pg_catalog.now()
     and r.token_attempts < 5
  returning r.token_attempts, r.status;
end;
$function$;

create or replace function public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer default 120
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_attempt_id is null
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 300 then
    raise exception 'invalid reset lease parameters';
  end if;

  select * into r
    from public.trainee_password_recovery_requests
   where id = p_request_id
   for update;

  if not found
     or r.token_hash is distinct from p_expected_verifier
     or r.token_attempts >= 5 then
    return 'invalid';
  end if;

  if r.reset_reconciliation_required then
    return 'blocked_unknown_outcome';
  end if;

  if r.status = 'approved' then
    if r.token_expires_at is null or r.token_expires_at <= pg_catalog.now() then
      update public.trainee_password_recovery_requests
         set status = 'expired', token_hash = null, token_expires_at = null,
             code_envelope = null, updated_at = pg_catalog.now()
       where id = p_request_id;
      return 'expired';
    end if;

    update public.trainee_password_recovery_requests
       set status = 'processing',
           reset_started_at = pg_catalog.now(),
           reset_recovery_until = pg_catalog.now() + interval '24 hours',
           reset_attempt_id = p_attempt_id,
           reset_lease_until = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
           updated_at = pg_catalog.now()
     where id = p_request_id;
    return 'acquired';
  end if;

  if r.status = 'processing' then
    if r.reset_lease_until is not null and r.reset_lease_until > pg_catalog.now() then
      return 'busy';
    end if;

    -- An expired lease is ambiguous: the remote Auth request may still be executing.
    update public.trainee_password_recovery_requests
       set reset_reconciliation_required = true,
           reset_lease_until = null,
           updated_at = pg_catalog.now()
     where id = p_request_id
       and status = 'processing'
       and reset_attempt_id is not distinct from r.reset_attempt_id;
    return 'blocked_unknown_outcome';
  end if;

  return 'invalid';
end;
$function$;

create or replace function public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  released_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then 'approved'
           else 'expired'
         end,
         token_hash = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_hash
           else null
         end,
         token_expires_at = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_expires_at
           else null
         end,
         code_envelope = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then code_envelope
           else null
         end,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
  returning id into released_id;
  return released_id is not null;
end;
$function$;

create or replace function public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  marked_id uuid;
begin
  update public.trainee_password_recovery_requests
     set reset_reconciliation_required = true,
         reset_lease_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_reconciliation_required = false
  returning id into marked_id;
  return marked_id is not null;
end;
$function$;

create or replace function public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  finished_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = 'completed',
         completed_at = pg_catalog.now(),
         token_hash = null,
         token_expires_at = null,
         code_envelope = null,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         reset_reconciliation_required = false,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
     and token_hash = p_expected_verifier
  returning id into finished_id;
  return finished_id is not null;
end;
$function$;

-- Explicitly remove default/browser execution; service_role is the only runtime caller.
revoke all on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_trainee_password_reset_lease(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_trainee_password_reset(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) to service_role;
grant execute on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) to service_role;
grant execute on function public.release_trainee_password_reset_lease(uuid, uuid) to service_role;
grant execute on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) to service_role;
grant execute on function public.finish_trainee_password_reset(uuid, uuid, text) to service_role;

commit;
 then return 'invalid'; end if;
  if p_claim_expires_at <= pg_catalog.now() then return 'invalid'; end if;
  if p_claim_expires_at > pg_catalog.now() + interval '24 hours 5 minutes' then return 'invalid'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_trainee_id::text, 0)
  );

  select *
    into current_request
    from public.trainee_password_recovery_requests
   where trainee_id = p_trainee_id
     and status in ('pending', 'approved', 'processing')
   order by requested_at desc
   limit 1
   for update;

  if found then
    if current_request.status = 'processing' then return 'processing'; end if;

    -- Missing expiry is treated as live/locked, never as permission to take over.
    if current_request.claim_expires_at is null
       or current_request.claim_expires_at > pg_catalog.now() then
      return 'open';
    end if;

    update public.trainee_password_recovery_requests
       set status = 'expired',
           token_hash = null,
           token_expires_at = null,
           code_envelope = null,
           claim_token_hash = null,
           claim_expires_at = null,
           request_ip_hash = null,
           request_phone_hash = null,
           updated_at = pg_catalog.now()
     where id = current_request.id
       and status in ('pending', 'approved')
       and claim_expires_at is not null
       and claim_expires_at <= pg_catalog.now();

    if not found then return 'open'; end if;
  end if;

  insert into public.trainee_password_recovery_requests (
    id, trainee_id, phone_normalized, status,
    claim_token_hash, claim_expires_at,
    request_ip_hash, request_phone_hash
  ) values (
    p_request_id, p_trainee_id, p_phone_normalized, 'pending',
    p_claim_token_hash, p_claim_expires_at,
    p_request_ip_hash, p_request_phone_hash
  );

  return 'created';
exception
  when unique_violation then return 'open';
end;
$function$;

create or replace function public.record_trainee_recovery_failed_attempt_no_sms(
  p_request_id uuid,
  p_expected_verifier text
) returns table(attempts smallint, new_status text)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return query
  update public.trainee_password_recovery_requests r
     set token_attempts = least(r.token_attempts + 1, 5)::smallint,
         status = case when r.token_attempts + 1 >= 5 then 'expired' else r.status end,
         token_hash = case when r.token_attempts + 1 >= 5 then null else r.token_hash end,
         token_expires_at = case when r.token_attempts + 1 >= 5 then null else r.token_expires_at end,
         code_envelope = case when r.token_attempts + 1 >= 5 then null else r.code_envelope end,
         updated_at = pg_catalog.now()
   where r.id = p_request_id
     and r.status = 'approved'
     and r.token_hash = p_expected_verifier
     and r.token_expires_at > pg_catalog.now()
     and r.token_attempts < 5
  returning r.token_attempts, r.status;
end;
$function$;

create or replace function public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer default 120
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_attempt_id is null
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 300 then
    raise exception 'invalid reset lease parameters';
  end if;

  select * into r
    from public.trainee_password_recovery_requests
   where id = p_request_id
   for update;

  if not found
     or r.token_hash is distinct from p_expected_verifier
     or r.token_attempts >= 5 then
    return 'invalid';
  end if;

  if r.reset_reconciliation_required then
    return 'blocked_unknown_outcome';
  end if;

  if r.status = 'approved' then
    if r.token_expires_at is null or r.token_expires_at <= pg_catalog.now() then
      update public.trainee_password_recovery_requests
         set status = 'expired', token_hash = null, token_expires_at = null,
             code_envelope = null, updated_at = pg_catalog.now()
       where id = p_request_id;
      return 'expired';
    end if;

    update public.trainee_password_recovery_requests
       set status = 'processing',
           reset_started_at = pg_catalog.now(),
           reset_recovery_until = pg_catalog.now() + interval '24 hours',
           reset_attempt_id = p_attempt_id,
           reset_lease_until = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
           updated_at = pg_catalog.now()
     where id = p_request_id;
    return 'acquired';
  end if;

  if r.status = 'processing' then
    if r.reset_lease_until is not null and r.reset_lease_until > pg_catalog.now() then
      return 'busy';
    end if;

    -- An expired lease is ambiguous: the remote Auth request may still be executing.
    update public.trainee_password_recovery_requests
       set reset_reconciliation_required = true,
           reset_lease_until = null,
           updated_at = pg_catalog.now()
     where id = p_request_id
       and status = 'processing'
       and reset_attempt_id is not distinct from r.reset_attempt_id;
    return 'blocked_unknown_outcome';
  end if;

  return 'invalid';
end;
$function$;

create or replace function public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  released_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then 'approved'
           else 'expired'
         end,
         token_hash = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_hash
           else null
         end,
         token_expires_at = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then token_expires_at
           else null
         end,
         code_envelope = case
           when token_expires_at > pg_catalog.now() and token_attempts < 5 then code_envelope
           else null
         end,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
  returning id into released_id;
  return released_id is not null;
end;
$function$;

create or replace function public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  marked_id uuid;
begin
  update public.trainee_password_recovery_requests
     set reset_reconciliation_required = true,
         reset_lease_until = null,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_reconciliation_required = false
  returning id into marked_id;
  return marked_id is not null;
end;
$function$;

create or replace function public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  finished_id uuid;
begin
  update public.trainee_password_recovery_requests
     set status = 'completed',
         completed_at = pg_catalog.now(),
         token_hash = null,
         token_expires_at = null,
         code_envelope = null,
         reset_attempt_id = null,
         reset_lease_until = null,
         reset_started_at = null,
         reset_recovery_until = null,
         reset_reconciliation_required = false,
         updated_at = pg_catalog.now()
   where id = p_request_id
     and status = 'processing'
     and reset_attempt_id = p_attempt_id
     and reset_lease_until > pg_catalog.now()
     and reset_reconciliation_required = false
     and token_hash = p_expected_verifier
  returning id into finished_id;
  return finished_id is not null;
end;
$function$;

-- Explicitly remove default/browser execution; service_role is the only runtime caller.
revoke all on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_trainee_password_reset_lease(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_trainee_password_reset(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) to service_role;
grant execute on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) to service_role;
grant execute on function public.release_trainee_password_reset_lease(uuid, uuid) to service_role;
grant execute on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) to service_role;
grant execute on function public.finish_trainee_password_reset(uuid, uuid, text) to service_role;

commit;
