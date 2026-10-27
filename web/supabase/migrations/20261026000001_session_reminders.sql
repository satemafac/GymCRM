-- Session reminders: a client is reminded of a confirmed session while they can still cancel it
-- for free.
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

-- WHEN a reminder is due. Before the studio's free-cancellation window closes, because that is
-- what a reminder is for: a client cancelling the day before a 24-hour window closes keeps the
-- credit, and one cancelling after it loses it (cancel_booking). The first cut reminded 24 hours
-- ahead, the very hour a 24-hour window closes, so "Can't make it? Cancel in the app" would
-- have sent everyone who took it up into a late cancel (decided 2026-10-26).
--
--   * Three hours before free cancellation ends: `starts_at - (window + 3h)`, the window read the
--     way cancel_booking reads it (`policies.cancellation_window_hours`, default 24).
--   * Never at night. Moving the reminder off the session's own time of day means a 7 AM
--     session would be reminded at 4 AM, so a time from 9 PM to 8 AM in the studio's zone moves
--     back to 8 PM the evening before. Earlier, never later: it is still before the window
--     closes. The evening is worked out on the studio's wall clock (`(date + time) at time
--     zone`), so a clock change cannot move it by an hour.
create or replace function public._session_reminder_due_at(
  _starts_at timestamptz,
  _window_hours integer,
  _time_zone text
)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
           when s.l::time >= time '21:00' then (s.l::date + time '20:00') at time zone _time_zone
           when s.l::time <  time '08:00' then ((s.l::date - 1) + time '20:00') at time zone _time_zone
           else s.t
         end
    from (
      select r.t, r.t at time zone _time_zone as l
        from (select _starts_at - make_interval(hours => _window_hours + 3) as t) r
    ) s
$$;

-- WHICH bookings are due. It lives here and only here; the cron route sends whatever this
-- hands it. A booking is claimed when ALL of these hold:
--
--   * it is 'confirmed'. A request nobody has approved is not a session yet, and a cancelled,
--     declined, completed or no-show booking is not one any more.
--   * it has not been reminded (`reminder_sent_at is null`).
--   * its reminder time (above) has come.
--   * it can still be cancelled for free. The cron runs hourly, so a reminder normally goes
--     out two to three hours before the window closes, and a run that was missed is made up by
--     the next — but once the window has closed a "cancel by…" message would be wrong, so it is
--     not sent. With no window at all (0 hours), the same holds up to the session itself.
--   * it starts more than 2 hours from now, whatever the window: by then they are on their way.
--   * it was confirmed at least 12 hours before its reminder time. A session booked or approved
--     later than that has just been announced, by notifyBookingCreated or notifyBookingDecision,
--     and that message IS the reminder; a second one hours later is noise. Such a booking is
--     simply never claimed: nothing marks it, it ages out.
--
-- "When it was confirmed" is `updated_at`. Bookings are written only through SECURITY DEFINER
-- RPCs (authenticated has SELECT only, 20260719000003): create_booking and
-- create_booking_series insert straight into 'confirmed', approve_booking moves 'requested' to
-- 'confirmed', and every other write (cancel_booking, decline_booking, mark_no_show,
-- complete_booking) takes it out of 'confirmed' — checked against every function that updates
-- bookings, 2026-10-26. So for a row this can see, the set_updated_at trigger's stamp is the
-- moment it was confirmed. A future write that leaves a booking confirmed (a reschedule, say)
-- must decide whether it is news; if it is, it should also clear `reminder_sent_at`.
--
-- `_time_zone` is the studio's (STUDIO_TIME_ZONE), passed by the cron as create_booking_series
-- is passed it. Claimed and marked in ONE statement, UPDATE … RETURNING, so two overlapping cron
-- runs cannot both read a row and both send (the shape of claim_due_check_in_reminders). The
-- `starts_at` bounds come first so the partial index does the narrowing: a reminder is never
-- more than window + 3h + 12h (the furthest the night moves it) before the session, plus an hour
-- for a clock change.
--
-- SECURITY DEFINER because the cron runs with no user session. service_role only: a browser has
-- no business claiming reminders, and granting it to `authenticated` would let any signed-in
-- user burn a whole studio's reminders without sending them.
create or replace function public.claim_due_session_reminders(_tenant uuid, _time_zone text)
returns table (
  booking_id    uuid,
  client_id     uuid,
  starts_at     timestamptz,
  location_name text,
  free_until    timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _window integer;
begin
  select coalesce((t.policies ->> 'cancellation_window_hours')::integer, 24)
    into _window
    from public.tenants t
   where t.id = _tenant;
  if _window is null then
    return;
  end if;

  return query
  with due as (
    update public.bookings b
       set reminder_sent_at = now()
     where b.tenant_id = _tenant
       and b.status = 'confirmed'
       and b.reminder_sent_at is null
       and b.starts_at > now() + interval '2 hours'
       and b.starts_at <= now() + make_interval(hours => _window + 16)
       and now() < b.starts_at - make_interval(hours => _window)
       and now() >= public._session_reminder_due_at(b.starts_at, _window, _time_zone)
       and b.updated_at <= public._session_reminder_due_at(b.starts_at, _window, _time_zone) - interval '12 hours'
    returning b.id, b.client_id, b.starts_at, b.location_id
  )
  select due.id, due.client_id, due.starts_at, l.name, due.starts_at - make_interval(hours => _window)
    from due
    left join public.locations l on l.id = due.location_id;
end;
$$;

revoke execute on function public._session_reminder_due_at(timestamptz, integer, text) from public, anon, authenticated;
grant execute on function public._session_reminder_due_at(timestamptz, integer, text) to service_role;
revoke execute on function public.claim_due_session_reminders(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_due_session_reminders(uuid, text) to service_role;
