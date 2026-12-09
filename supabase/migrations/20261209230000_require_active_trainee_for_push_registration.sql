-- Restrict trainee push subscription creation and modification to active,
-- authenticated owners. Keep owner-scoped DELETE available for logout cleanup.
drop policy if exists "Trainees add own push subscriptions" on public.trainee_push_subscriptions;
create policy "Trainees add own push subscriptions"
on public.trainee_push_subscriptions
for insert
to authenticated
with check (
  exists (
    select 1
    from public.trainees t
    where t.id = trainee_push_subscriptions.trainee_id
      and t.auth_user_id = (select auth.uid())
      and t.approval_status = 'active'
  )
);

drop policy if exists "Trainees update own push subscriptions" on public.trainee_push_subscriptions;
create policy "Trainees update own push subscriptions"
on public.trainee_push_subscriptions
for update
to authenticated
using (
  exists (
    select 1
    from public.trainees t
    where t.id = trainee_push_subscriptions.trainee_id
      and t.auth_user_id = (select auth.uid())
      and t.approval_status = 'active'
  )
)
with check (
  exists (
    select 1
    from public.trainees t
    where t.id = trainee_push_subscriptions.trainee_id
      and t.auth_user_id = (select auth.uid())
      and t.approval_status = 'active'
  )
);
