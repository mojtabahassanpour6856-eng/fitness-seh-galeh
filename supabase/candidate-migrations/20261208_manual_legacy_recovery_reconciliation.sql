-- MANUAL CUTOVER CANDIDATE ONLY — DO NOT RUN AUTOMATICALLY.
-- Production was inspected read-only on 2026-12-08 and contained exactly:
--   pending: 3
--   approved: 4
--   processing: 0
-- These legacy requests predate browser-bound claim credentials. They cannot be
-- transferred safely into the new pre-auth flow. This script expires them only
-- after the coach/operator has independently confirmed that all seven requests
-- may be closed. It contains no student identifiers or PII.
--
-- This file is deliberately outside supabase/migrations/. It has NOT been run.
-- Execution requires explicit owner approval and a fresh read-only count check.
-- If any count differs, the transaction aborts without changing rows.

begin;

lock table public.trainee_password_recovery_requests in share row exclusive mode;

do $preflight$
declare
  pending_count integer;
  approved_count integer;
  processing_count integer;
  over_limit_count integer;
begin
  select
    count(*) filter (where status = 'pending')::integer,
    count(*) filter (where status = 'approved')::integer,
    count(*) filter (where status = 'processing')::integer,
    count(*) filter (where token_attempts > 5)::integer
  into pending_count, approved_count, processing_count, over_limit_count
  from public.trainee_password_recovery_requests;

  if pending_count <> 3 or approved_count <> 4
     or processing_count <> 0 or over_limit_count <> 0 then
    raise exception
      'legacy recovery reconciliation aborted: observed pending %, approved %, processing %, attempts_over_5 %; expected 3, 4, 0, 0',
      pending_count, approved_count, processing_count, over_limit_count;
  end if;
end;
$preflight$;

do $close_legacy$
declare
  affected integer;
begin
  update public.trainee_password_recovery_requests
     set status = 'expired',
         token_hash = null,
         token_expires_at = null,
         updated_at = pg_catalog.now()
   where status in ('pending', 'approved');

  get diagnostics affected = row_count;
  if affected <> 7 then
    raise exception 'legacy recovery reconciliation aborted: expected to close 7 requests, closed %', affected;
  end if;
end;
$close_legacy$;

-- Safe default: this candidate always rolls back when run as-is.
-- After a fresh count check and explicit owner approval, an operator may replace
-- this final ROLLBACK with COMMIT in a separately reviewed execution copy.
rollback;
