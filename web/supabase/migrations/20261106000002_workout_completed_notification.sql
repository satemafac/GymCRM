-- The trainer hears when a client finishes a workout (O21, his email of 2026-11-05: "ensure I am
-- notified when clients complete a workout"). A finished workout was recorded
-- (workout_assignments.completed_at) and showed on the client's page, but nothing told him: there
-- was no notification for it. The notice is written by finishWorkout (lib/workout-finish.ts) with
-- the service role, like every other notification; this adds its type.

alter type public.notification_type add value if not exists 'workout_completed';
