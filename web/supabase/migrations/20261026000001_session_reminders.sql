-- Session reminders: a client is reminded the day before a confirmed session.
--
-- The open half of Phase 3's "transactional notification polish" (check-in nudges shipped
-- 2026-07-20). A weekly series is ordinary bookings (20261014000002), so each week is reminded
-- on its own and nothing here needs to know series exist.
--
-- `reminder_sent_at` is the idempotency key, as `check_ins.reminded_at` is for check-ins:
-- Vercel Cron can fire a job twice and a handler can be retried, and a client who gets the
-- same reminder three times mutes the app.

alter table public.bookings
  add column if not exists reminder_sent_at timestamptz;

alter type public.notification_type add value if not exists 'session_reminder';

-- The sweep only ever asks for confirmed, un-reminded rows — a small slice of a table that
-- grows forever.
create index if not exists bookings_needs_reminder_idx
  on public.bookings (tenant_id, starts_at)
  where status = 'confirmed' and reminder_sent_at is null;

-- THE RULE. It lives here and only here; the cron route sends whatever this hands it.
--
-- A booking is due its reminder when ALL of these hold:
--
--   * it is 'confirmed'. A request nobody has approved is not a session yet, and a cancelled,
--     declined, completed or no-show booking is not one any more.
--   * it has not been reminded (`reminder_sent_at is null`).
--   * it starts within the next 24 hours. The cron runs hourly, so in the normal case a
--     session is claimed by the first run less than a day before it: between 23 and 24 hours
--     ahead, "the day before" at about the same time of day.
--   * it starts MORE than 2 hours from now. That is the catch-up rule: a run that was missed
--     (a Vercel outage, a failed deploy) is made up by the next one, which claims everything
--     the missed run would have — but a session already past, or about to start, is never
--     reminded. Two hours out, the client is on their way or not coming, and a "tomorrow"
--     message would be wrong as well as late.
--   * it was confirmed at least 36 hours before it starts. A session booked or approved less
--     than a day and a half ahead has just been announced — by notifyBookingCreated, or by
--     notifyBookingDecision when a request was approved — at most 12 hours before this
--     reminder would go. That message IS the reminder; a second one an hour later is noise.
--     Such a booking is simply never claimed: nothing marks it, it ages out of the window.
--
-- "When it was confirmed" is `updated_at`. Bookings are written only through SECURITY
-- DEFINER RPCs (authenticated has SELECT only, 20260719000003): create_booking and
-- create_booking_series insert straight into 'confirmed', approve_booking moves 'requested'
-- to 'confirmed', and every other write to a confirmed booking (cancel, no-show, complete)
-- takes it out of 'confirmed'. So for a row this function can see, the last write — and
-- the set_updated_at trigger's stamp — is the moment it was confirmed. A future write that
-- leaves a booking confirmed (a reschedule, say) must decide whether it is news; if it is,
-- it should also clear `reminder_sent_at`.
--
-- The windows are absolute hours, not wall-clock days: "24 hours before" and "the same time
-- yesterday" differ by an hour across a clock change, which does not matter for a reminder.
-- What the client SEES is studio time, rendered in TypeScript (lib/session-reminder.ts).
--
-- Claimed and marked in ONE statement, UPDATE … RETURNING, so two overlapping cron runs
-- cannot both read a row and both send (the shape of claim_due_check_in_reminders).
--
-- SECURITY DEFINER because the cron runs with no user session. service_role only: a browser
-- has no business claiming reminders, and granting it to `authenticated` would let any
-- signed-in user burn a whole studio's reminders without sending them.
create or replace function public.claim_due_session_reminders(_tenant uuid)
returns table (
  booking_id    uuid,
  client_id     uuid,
  starts_at     timestamptz,
  location_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    update public.bookings b
       set reminder_sent_at = now()
     where b.tenant_id = _tenant
       and b.status = 'confirmed'
       and b.reminder_sent_at is null
       and b.starts_at <= now() + interval '24 hours'
       and b.starts_at >  now() + interval '2 hours'
       and b.updated_at <= b.starts_at - interval '36 hours'
    returning b.id, b.client_id, b.starts_at, b.location_id
  )
  select due.id, due.client_id, due.starts_at, l.name
    from due
    left join public.locations l on l.id = due.location_id;
end;
$$;

revoke execute on function public.claim_due_session_reminders(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_session_reminders(uuid) to service_role;
