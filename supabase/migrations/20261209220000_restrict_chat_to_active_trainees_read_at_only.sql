-- Stage 56: restrict chat access to active trainee relationships and read-state-only updates.
-- Safe for existing rows: no data is inserted, updated, or deleted.
begin;

drop policy if exists coach_chat_messages_select_participant on public.coach_chat_messages;
drop policy if exists coach_chat_messages_insert_participant on public.coach_chat_messages;
drop policy if exists coach_chat_messages_update_read_state on public.coach_chat_messages;

create policy coach_chat_messages_select_active_participant
on public.coach_chat_messages
for select
to authenticated
using (
  exists (
    select 1
    from public.trainees t
    where t.id = coach_chat_messages.trainee_id
      and t.approval_status = 'active'
      and (
        t.auth_user_id = (select auth.uid())
        or (t.coach_user_id = (select auth.uid()) and private.is_coach())
      )
  )
);

create policy coach_chat_messages_insert_active_participant
on public.coach_chat_messages
for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and char_length(btrim(body)) between 1 and 4000
  and exists (
    select 1
    from public.trainees t
    where t.id = coach_chat_messages.trainee_id
      and t.approval_status = 'active'
      and (
        t.auth_user_id = (select auth.uid())
        or (t.coach_user_id = (select auth.uid()) and private.is_coach())
      )
  )
);

create policy coach_chat_messages_update_read_at_only
on public.coach_chat_messages
for update
to authenticated
using (
  sender_id <> (select auth.uid())
  and exists (
    select 1
    from public.trainees t
    where t.id = coach_chat_messages.trainee_id
      and t.approval_status = 'active'
      and (
        t.auth_user_id = (select auth.uid())
        or (t.coach_user_id = (select auth.uid()) and private.is_coach())
      )
  )
)
with check (
  sender_id <> (select auth.uid())
  and exists (
    select 1
    from public.trainees t
    where t.id = coach_chat_messages.trainee_id
      and t.approval_status = 'active'
      and (
        t.auth_user_id = (select auth.uid())
        or (t.coach_user_id = (select auth.uid()) and private.is_coach())
      )
  )
);

-- Remove any table-level UPDATE grant, then expose only read_at for acknowledgement.
revoke update on table public.coach_chat_messages from anon, authenticated;
grant update (read_at) on table public.coach_chat_messages to authenticated;

commit;
