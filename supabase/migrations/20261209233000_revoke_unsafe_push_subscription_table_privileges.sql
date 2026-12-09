-- Keep authenticated clients limited to row-level CRUD on push subscriptions.
-- TRUNCATE bypasses RLS, while REFERENCES and TRIGGER are not needed by the app.
REVOKE TRUNCATE, REFERENCES, TRIGGER
ON TABLE public.trainee_push_subscriptions
FROM authenticated;

REVOKE TRUNCATE, REFERENCES, TRIGGER
ON TABLE public.coach_push_subscriptions
FROM authenticated;
