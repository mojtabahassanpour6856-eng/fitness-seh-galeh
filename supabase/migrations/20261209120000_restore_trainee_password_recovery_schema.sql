-- Canonical, additive schema snapshot for trainee password recovery.
-- The four historical migration versions below are present in the test project's
-- migration ledger, but their original SQL files were absent from this repository:
--   20261124185442 no_sms_recovery_atomic_candidates
--   20261124185445 recovery_auth_ambiguity_fail_closed
--   20261124185448 pre_auth_recovery_claims
--   20261126161950 atomic_pre_auth_recovery_request_20261126180000
--
-- This migration does NOT replay or rewrite those historical versions. It captures
-- the currently verified recovery table, constraints, indexes, RLS, RPCs and grants
-- in one forward-only, idempotent migration for future database reconstruction.
-- It contains no row inserts, updates, deletes, or secret values.

begin;

create table if not exists public.trainee_password_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  trainee_id uuid not null references public.trainees(id) on delete cascade,
  phone_normalized text not null,
  status text not null default 'pending',
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  token_hash text,
  token_expires_at timestamptz,
  token_attempts smallint not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  code_envelope text,
  reset_attempt_id uuid,
  reset_lease_until timestamptz,
  reset_started_at timestamptz,
  reset_recovery_until timestamptz,
  reset_reconciliation_required boolean not null default false,
  claim_token_hash text,
  claim_expires_at timestamptz,
  request_ip_hash text,
  request_phone_hash text
);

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

do $migration$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_requests_trainee_id_fkey') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_requests_trainee_id_fkey
      foreign key (trainee_id) references public.trainees(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_requests_reviewed_by_fkey') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_requests_reviewed_by_fkey
      foreign key (reviewed_by) references auth.users(id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_requests_phone_normalized_check') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_requests_phone_normalized_check
      check (left(phone_normalized, 4) = '+989' and length(phone_normalized) = 13 and substring(phone_normalized from 5) ~ '^[0-9]{9}$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_requests_status_check') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_requests_status_check
      check (status = any (array['pending','approved','processing','rejected','completed','expired']::text[]));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_requests_state_check') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_requests_state_check
      check (
        ((status = any (array['pending','rejected']::text[])) and token_hash is null and token_expires_at is null)
        or ((status = any (array['approved','processing']::text[])) and token_hash is not null and token_expires_at is not null)
        or status = any (array['completed','expired']::text[])
      );
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_requests_token_attempts_check') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_requests_token_attempts_check
      check (token_attempts >= 0 and token_attempts <= 5);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_claim_hash_format') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_claim_hash_format
      check (claim_token_hash is null or claim_token_hash ~ '^[A-Za-z0-9_-]{43,128}$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_ip_hash_format') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_ip_hash_format
      check (request_ip_hash is null or request_ip_hash ~ '^[0-9a-f]{64}$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trainee_password_recovery_requests'::regclass and conname = 'trainee_password_recovery_phone_hash_format') then
    alter table public.trainee_password_recovery_requests
      add constraint trainee_password_recovery_phone_hash_format
      check (request_phone_hash is null or request_phone_hash ~ '^[0-9a-f]{64}$');
  end if;
end
$migration$;

create index if not exists idx_trainee_password_recovery_requests_reviewed_by_fk
  on public.trainee_password_recovery_requests using btree (reviewed_by);
create index if not exists trainee_password_recovery_status_requested_at
  on public.trainee_password_recovery_requests using btree (status, requested_at desc);
create unique index if not exists trainee_password_recovery_one_open_request_per_trainee
  on public.trainee_password_recovery_requests using btree (trainee_id)
  where status = any (array['pending','approved','processing']::text[]);
create index if not exists trainee_password_recovery_claim_expiry_idx
  on public.trainee_password_recovery_requests using btree (claim_expires_at)
  where claim_token_hash is not null;

alter table public.trainee_password_recovery_requests enable row level security;

do $migration$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'trainee_password_recovery_requests'
      and policyname = 'deny_public_access_password_recovery_requests'
  ) then
    create policy deny_public_access_password_recovery_requests
      on public.trainee_password_recovery_requests
      as permissive for all to anon, authenticated
      using (false) with check (false);
  end if;
end
$migration$;

revoke all on table public.trainee_password_recovery_requests from anon, authenticated;
grant all on table public.trainee_password_recovery_requests to service_role;

create or replace function public.claim_trainee_recovery_code_no_sms(
  p_request_id uuid,
  p_expected_verifier text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  claimed_id uuid;
begin
  update public.trainee_password_recovery_requests r
     set status = 'processing',
         updated_at = pg_catalog.now()
   where r.id = p_request_id
     and r.status = 'approved'
     and r.token_hash = p_expected_verifier
     and r.token_expires_at > pg_catalog.now()
     and r.token_attempts < 5
  returning r.id into claimed_id;
  return claimed_id is not null;
end;
$function$;

create or replace function public.record_trainee_recovery_failed_attempt_no_sms(
  p_request_id uuid,
  p_expected_verifier text
)
returns table(attempts smallint, new_status text)
language plpgsql
security definer
set search_path to ''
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

create or replace function public.create_trainee_password_recovery_request_no_sms(
  p_request_id uuid,
  p_trainee_id uuid,
  p_phone_normalized text,
  p_claim_token_hash text,
  p_claim_expires_at timestamptz,
  p_request_ip_hash text,
  p_request_phone_hash text
)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  current_request public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null then return 'invalid'; end if;
  if p_trainee_id is null then return 'invalid'; end if;
  if p_phone_normalized is null then return 'invalid'; end if;
  if p_claim_token_hash is null then return 'invalid'; end if;
  if p_request_ip_hash is null then return 'invalid'; end if;
  if p_request_phone_hash is null then return 'invalid'; end if;
  if p_claim_expires_at is null then return 'invalid'; end if;
  if p_phone_normalized !~ '^\+989[0-9]{9}$' then return 'invalid'; end if;
  if p_claim_token_hash !~ '^[A-Za-z0-9_-]{43}$' then return 'invalid'; end if;
  if p_request_ip_hash !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  if p_request_phone_hash !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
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
    if current_request.status = 'processing' then
      return 'processing';
    end if;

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

    if not found then
      return 'open';
    end if;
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
  when unique_violation then
    return 'open';
end;
$function$;

create or replace function public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer default 120
)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r public.trainee_password_recovery_requests%rowtype;
begin
  if p_lease_seconds < 30 or p_lease_seconds > 300 then
    raise exception 'invalid lease duration';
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
           reset_lease_until = pg_catalog.now() + make_interval(secs => p_lease_seconds),
           updated_at = pg_catalog.now()
     where id = p_request_id;
    return 'acquired';
  end if;

  if r.status = 'processing' then
    if r.reset_lease_until is not null and r.reset_lease_until > pg_catalog.now() then
      return 'busy';
    end if;

    -- A lease may have expired while its Auth HTTP request is still executing remotely.
    -- Quarantine permanently for trainee automation; never assign a second attempt.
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

create or replace function public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
)
returns boolean
language plpgsql
security definer
set search_path to ''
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

create or replace function public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
)
returns boolean
language plpgsql
security definer
set search_path to ''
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

create or replace function public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
)
returns boolean
language plpgsql
security definer
set search_path to ''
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

revoke all on function public.claim_trainee_recovery_code_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) from public, anon, authenticated;
revoke all on function public.create_trainee_password_recovery_request_no_sms(uuid, uuid, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.finish_trainee_password_reset(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_trainee_password_reset_lease(uuid, uuid) from public, anon, authenticated;

grant execute on function public.claim_trainee_recovery_code_no_sms(uuid, text) to service_role;
grant execute on function public.record_trainee_recovery_failed_attempt_no_sms(uuid, text) to service_role;
grant execute on function public.create_trainee_password_recovery_request_no_sms(uuid, uuid, text, text, timestamptz, text, text) to service_role;
grant execute on function public.begin_or_resume_trainee_password_reset(uuid, text, uuid, integer) to service_role;
grant execute on function public.finish_trainee_password_reset(uuid, uuid, text) to service_role;
grant execute on function public.mark_trainee_password_reset_reconciliation_required(uuid, uuid) to service_role;
grant execute on function public.release_trainee_password_reset_lease(uuid, uuid) to service_role;

commit;
