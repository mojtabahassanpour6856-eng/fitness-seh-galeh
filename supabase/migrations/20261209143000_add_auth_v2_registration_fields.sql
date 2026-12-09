-- Additive fields required by the Auth V2 trainee registration form.
-- Existing requests are preserved; all new columns are nullable for compatibility.
ALTER TABLE public.trainee_registration_requests
  ADD COLUMN IF NOT EXISTS age integer,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS preferred_time_slot text;
