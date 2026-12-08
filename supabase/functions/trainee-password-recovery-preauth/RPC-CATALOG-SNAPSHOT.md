# Pre-auth recovery RPC snapshot — isolated test project

Status: READ-ONLY CATALOG SNAPSHOT. This is documentation, not an executable migration.
Source project: isolated test project `udptdznbvewkublvzmtm`.
Captured from `pg_get_functiondef` on 2026-12-08. No table rows or secret values were read.

> Do not copy this file into a migration or deploy it without a fresh review against the exact base schema, PostgreSQL version, role grants, and the four original migration sources.

## Observed schema security

- Both `public.trainee_password_recovery_requests` and `private.registration_rate_limits` are owned by postgres.
- RLS enabled on both; FORCE ROW LEVEL SECURITY is false on both.
- Both have explicit deny-all policies for `anon` and `authenticated`.
- No user-defined triggers were found on either table.
- `registration_rate_limits` has a private schema table with only postgres table privileges in the inspected role-grant view.
- Recovery table has postgres and service_role table privileges; no anon/authenticated direct table grants observed.
- Eight functions below are SECURITY DEFINER, have an empty search_path, and routine privilege inspection showed EXECUTE only for postgres and service_role (no anon/authenticated grant observed).

## Function definitions captured

### 1. consume_registration_rate_limit

```sql
CREATE OR REPLACE FUNCTION public.consume_registration_rate_limit(
  p_key_hash text,
  p_window_seconds integer DEFAULT 3600,
  p_max_requests integer DEFAULT 5
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_count integer;
  v_now timestamptz := pg_catalog.now();
begin
  if p_key_hash is null or p_key_hash !~ '^[a-f0-9]{64}$'
     or p_window_seconds < 60 or p_window_seconds > 86400
     or p_max_requests < 1 or p_max_requests > 100 then
    return false;
  end if;

  insert into private.registration_rate_limits as current_limit
    (key_hash, window_started_at, request_count, updated_at)
  values (p_key_hash, v_now, 1, v_now)
  on conflict (key_hash) do update
    set window_started_at = case
          when current_limit.window_started_at <= v_now - pg_catalog.make_interval(secs => p_window_seconds)
            then v_now else current_limit.window_started_at end,
        request_count = case
          when current_limit.window_started_at <= v_now - pg_catalog.make_interval(secs => p_window_seconds)
            then 1 else current_limit.request_count + 1 end,
        updated_at = v_now
  returning request_count into v_count;

  return v_count <= p_max_requests;
end;
$function$;
```

### 2. create_trainee_password_recovery_request_no_sms

```sql
CREATE OR REPLACE FUNCTION public.create_trainee_password_recovery_request_no_sms(
  p_request_id uuid,
  p_trainee_id uuid,
  p_phone_normalized text,
  p_claim_token_hash text,
  p_claim_expires_at timestamp with time zone,
  p_request_ip_hash text,
  p_request_phone_hash text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  current_request public.trainee_password_recovery_requests%rowtype;
begin
  if p_request_id is null or p_trainee_id is null or p_phone_normalized is null
     or p_claim_token_hash is null or p_request_ip_hash is null
     or p_request_phone_hash is null or p_claim_expires_at is null then
    return 'invalid';
  end if;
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
```

### 3. record_trainee_recovery_failed_attempt_no_sms

```sql
CREATE OR REPLACE FUNCTION public.record_trainee_recovery_failed_attempt_no_sms(
  p_request_id uuid,
  p_expected_verifier text
)
RETURNS TABLE(attempts smallint, new_status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
```

### 4. begin_or_resume_trainee_password_reset

```sql
CREATE OR REPLACE FUNCTION public.begin_or_resume_trainee_password_reset(
  p_request_id uuid,
  p_expected_verifier text,
  p_attempt_id uuid,
  p_lease_seconds integer DEFAULT 120
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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

  if r.reset_reconciliation_required then return 'blocked_unknown_outcome'; end if;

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
```

### 5. release_trainee_password_reset_lease

```sql
CREATE OR REPLACE FUNCTION public.release_trainee_password_reset_lease(
  p_request_id uuid,
  p_attempt_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
```

### 6. mark_trainee_password_reset_reconciliation_required

```sql
CREATE OR REPLACE FUNCTION public.mark_trainee_password_reset_reconciliation_required(
  p_request_id uuid,
  p_attempt_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
```

### 7. finish_trainee_password_reset

```sql
CREATE OR REPLACE FUNCTION public.finish_trainee_password_reset(
  p_request_id uuid,
  p_attempt_id uuid,
  p_expected_verifier text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
```

### 8. claim_trainee_recovery_code_no_sms

```sql
CREATE OR REPLACE FUNCTION public.claim_trainee_recovery_code_no_sms(
  p_request_id uuid,
  p_expected_verifier text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
```

## Important review observations

1. `claim_trainee_recovery_code_no_sms` exists in the database but the current pre-auth Edge Function source uses `begin_or_resume_trainee_password_reset` instead. Determine whether the former is intentionally retained for compatibility or is obsolete before packaging a migration.
2. The observed state check constraint requires token hash and expiry for `approved` and `processing`, and requires both null for `pending`, `rejected`, `completed`, and `expired`. Any migration must preserve this state machine.
3. The request-creation RPC uses an advisory transaction lock per trainee and treats a missing claim expiry as locked. Preserve that fail-closed behavior.
4. The reset RPCs quarantine an expired lease because a remote Auth request may still be running. Do not add automatic retries after an unknown remote outcome.
5. The table has no user-defined triggers in this isolated project. Do not add a trigger by assumption.
6. PostgreSQL dependency catalog output did not enumerate PL/pgSQL body references reliably; the function bodies above explicitly reference the two tables, built-in catalog functions, and (for rate limiting) `private.registration_rate_limits`. A full dependency review must include manual body inspection and schema-qualified references.

## Explicit non-actions

- No SQL was applied to test or production.
- No Edge Function was deployed.
- No production branch or main branch was modified.
- No student data or secret values were read.
