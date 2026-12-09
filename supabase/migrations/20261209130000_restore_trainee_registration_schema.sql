-- Restore the verified trainee-registration schema and atomic review path.
-- Source of truth: read-only catalog inspection of fitness-seh-galeh-test.
-- This migration contains schema/function definitions only; no trainee rows are copied,
-- inserted, updated, or deleted.

begin;

create schema if not exists private;

create table if not exists public.trainee_registration_requests (
  id uuid not null default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  phone_normalized text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  trainee_id uuid,
  weekly_sessions smallint,
  training_days text,
  training_time time without time zone,
  birth_date date,
  current_weight numeric,
  height numeric,
  goal text,
  training_history text,
  injuries text,
  training_type text,
  home_equipment text,
  request_secret_hash text,
  login_claiming_at timestamptz,
  login_claimed_at timestamptz,
  age integer,
  notes text,
  preferred_time_slot text,
  constraint trainee_registration_requests_pkey primary key (id),
  constraint trainee_registration_requests_status_check
    check (status = any (array['pending','approved','rejected']::text[])),
  constraint trainee_registration_requests_preferred_time_slot_check
    check (preferred_time_slot is null or preferred_time_slot = any (array['صبح','ظهر','عصر','شب']::text[]))
);

create table if not exists private.registration_rate_limits (
  key_hash text not null,
  window_started_at timestamptz not null,
  request_count integer not null,
  updated_at timestamptz not null default now(),
  constraint registration_rate_limits_pkey primary key (key_hash),
  constraint registration_rate_limits_key_hash_check
    check (key_hash ~ '^[a-f0-9]{64}$'),
  constraint registration_rate_limits_request_count_check
    check (request_count >= 1)
);

create index if not exists trainee_registration_requests_claim_idx
  on public.trainee_registration_requests using btree (id, status, login_claimed_at);

create unique index if not exists trainee_registration_requests_one_pending_phone
  on public.trainee_registration_requests using btree (phone_normalized)
  where status = 'pending';

alter table public.trainee_registration_requests enable row level security;
alter table private.registration_rate_limits enable row level security;

do $migration$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'trainee_registration_requests'
      and policyname = 'trainee_registration_requests_coach_select'
  ) then
    create policy trainee_registration_requests_coach_select
      on public.trainee_registration_requests
      for select to authenticated
      using (
        exists (
          select 1
          from public.profiles p
          where p.id = (select auth.uid())
            and p.role = 'coach'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'private'
      and tablename = 'registration_rate_limits'
      and policyname = 'deny_public_access_registration_rate_limits'
  ) then
    create policy deny_public_access_registration_rate_limits
      on private.registration_rate_limits
      as permissive for all to anon, authenticated
      using (false) with check (false);
  end if;
end
$migration$;

revoke all on table public.trainee_registration_requests from public, anon, authenticated;
grant select on table public.trainee_registration_requests to authenticated;
grant all on table public.trainee_registration_requests to service_role;

revoke all on table private.registration_rate_limits from public, anon, authenticated, service_role;

create or replace function public.consume_registration_rate_limit(
  p_key_hash text,
  p_window_seconds integer default 3600,
  p_max_requests integer default 5
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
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

create or replace function private.review_trainee_registration_atomic(
  p_request_id uuid,
  p_decision text,
  p_coach_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $function$
declare
  v_request public.trainee_registration_requests%rowtype;
  v_trainee public.trainees%rowtype;
  v_coach_count integer;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'invalid_decision';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_coach_id and role = 'coach'
  ) then
    raise exception 'coach_not_authorized';
  end if;

  select count(*) into v_coach_count
  from public.profiles where role = 'coach';
  if v_coach_count <> 1 then
    raise exception 'coach_ownership_not_configured';
  end if;

  select * into v_request
  from public.trainee_registration_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'request_not_found';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'request_already_reviewed';
  end if;

  select * into v_trainee
  from public.trainees
  where id = v_request.trainee_id
  for update;

  if not found or v_trainee.auth_user_id is null then
    raise exception 'trainee_account_not_linked';
  end if;

  if p_decision = 'approve' then
    update public.trainees
    set approval_status = 'active',
        coach_user_id = p_coach_id,
        age = coalesce(v_request.age, age),
        current_weight = coalesce(v_request.current_weight, current_weight),
        height = coalesce(v_request.height, height),
        goal = coalesce(v_request.goal, goal),
        training_level = coalesce(v_request.training_history, training_level),
        training_history = coalesce(v_request.training_history, training_history),
        injuries = coalesce(v_request.injuries, injuries),
        limitations = coalesce(v_request.injuries, limitations),
        training_type = coalesce(v_request.training_type, training_type),
        home_equipment = coalesce(v_request.home_equipment, home_equipment),
        weekly_sessions = v_request.weekly_sessions,
        training_days = v_request.training_days,
        training_time = v_request.training_time,
        preferred_time_slot = coalesce(v_request.preferred_time_slot, preferred_time_slot),
        club_registration_date = coalesce(club_registration_date, current_date)
    where id = v_trainee.id;

    if nullif(btrim(v_request.notes), '') is not null then
      insert into public.trainee_notes (trainee_id, note)
      values (v_trainee.id, btrim(v_request.notes));
    end if;

    update public.trainee_registration_requests
    set status = 'approved',
        reviewed_at = now(),
        reviewed_by = p_coach_id
    where id = v_request.id;

    return jsonb_build_object(
      'success', true,
      'status', 'approved',
      'trainee_id', v_trainee.id
    );
  else
    update public.trainee_registration_requests
    set status = 'rejected',
        reviewed_at = now(),
        reviewed_by = p_coach_id
    where id = v_request.id;

    delete from public.trainees where id = v_trainee.id;

    return jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'auth_user_id', v_trainee.auth_user_id
    );
  end if;
end;
$function$;

create or replace function public.review_trainee_registration_atomic(
  p_request_id uuid,
  p_decision text,
  p_coach_id uuid
)
returns jsonb
language sql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $function$
  select private.review_trainee_registration_atomic(
    p_request_id, p_decision, p_coach_id
  );
$function$;

create or replace function public.apply_approved_registration_details()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
begin
  if new.status = 'approved'
     and new.trainee_id is not null
     and (old.status is distinct from new.status or old.trainee_id is distinct from new.trainee_id) then
    update public.trainees
    set weekly_sessions = coalesce(new.weekly_sessions, weekly_sessions),
        training_days = coalesce(nullif(trim(new.training_days), ''), training_days),
        training_time = coalesce(new.training_time, training_time),
        club_registration_date = coalesce(club_registration_date, current_date)
    where id = new.trainee_id;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_apply_approved_registration_details
  on public.trainee_registration_requests;

create trigger trg_apply_approved_registration_details
after update of status, trainee_id
on public.trainee_registration_requests
for each row
execute function public.apply_approved_registration_details();

revoke all on function public.consume_registration_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_registration_rate_limit(text, integer, integer)
  to service_role;

revoke all on function private.review_trainee_registration_atomic(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function private.review_trainee_registration_atomic(uuid, text, uuid)
  to service_role;

revoke all on function public.review_trainee_registration_atomic(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.review_trainee_registration_atomic(uuid, text, uuid)
  to service_role;

revoke all on function public.apply_approved_registration_details()
  from public, anon, authenticated, service_role;

commit;
