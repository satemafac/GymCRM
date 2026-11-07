-- The Business page's revenue and sessions report, counted in the database.
--
-- It used to read every booking of the last six months (with no upper bound, so every future
-- week of every weekly series too) and every paid order, as rows, and count them in the app.
-- PostgREST returns at most 1000 rows (`max_rows`) and drops the rest without an error: at two
-- sessions a week for thirty clients, six months is about 1,560 bookings, and "sessions
-- delivered" would have come out short every month with nothing looking wrong.
--
-- The months are the STUDIO's (_time_zone, which the app passes): the six calendar months ending
-- with the one the studio is in at _now. The app worked those out from the server's UTC clock,
-- so from 8 PM Eastern on a month's last evening it thought next month had begun.
--
-- The rules are the app's, unchanged:
--   * revenue: orders that are paid, by when they were made;
--   * delivered: bookings marked completed, by when they start;
--   * no-shows: bookings marked no_show;
--   * unmarked: bookings still confirmed whose start has passed (_now) — shown apart, never
--     counted as delivered;
--   * credits owed: every balance in the workspace, added up.
--
-- SECURITY INVOKER, so each table's RLS decides what is counted; on top of that it is
-- staff-only, and anyone else gets null. One jsonb value comes back — a scalar, so no row cap.
create function public.business_report(_tenant uuid, _now timestamptz, _months int, _time_zone text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with staff as (
    select public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) as ok
  ),
  months as (
    -- Each month as a wall-clock timestamp at its first midnight, newest first.
    select (date_trunc('month', _now at time zone _time_zone) - make_interval(months => i))::timestamp as m
      from generate_series(0, least(greatest(_months, 1), 36) - 1) as i
  ),
  span as (
    select (min(m) at time zone _time_zone) as from_at,
           ((max(m) + interval '1 month') at time zone _time_zone) as to_at
      from months
  ),
  revenue as (
    select date_trunc('month', o.created_at at time zone _time_zone) as m,
           sum(o.amount_cents)::bigint as cents
      from public.orders o, span s
     where o.tenant_id = _tenant
       and o.status = 'paid'
       and o.created_at >= s.from_at and o.created_at < s.to_at
     group by 1
  ),
  sessions as (
    select date_trunc('month', b.starts_at at time zone _time_zone) as m,
           count(*) filter (where b.status = 'completed')::int as delivered,
           count(*) filter (where b.status = 'confirmed' and b.starts_at < _now)::int as unmarked,
           count(*) filter (where b.status = 'no_show')::int as no_shows
      from public.bookings b, span s
     where b.tenant_id = _tenant
       and b.starts_at >= s.from_at and b.starts_at < s.to_at
     group by 1
  )
  select case
    when (select ok from staff) then jsonb_build_object(
      'months', (
        select jsonb_agg(
                 jsonb_build_object(
                   'month', to_char(mo.m, 'YYYY-MM'),
                   'revenue_cents', coalesce(r.cents, 0),
                   'delivered', coalesce(se.delivered, 0),
                   'unmarked', coalesce(se.unmarked, 0),
                   'no_shows', coalesce(se.no_shows, 0)
                 ) order by mo.m desc)
          from months mo
          left join revenue r on r.m = mo.m
          left join sessions se on se.m = mo.m
      ),
      'outstanding_credits', (
        select coalesce(sum(c.balance), 0)::bigint from public.credit_balances c where c.tenant_id = _tenant
      )
    )
  end
$$;

-- Default privileges are revoked in this project: name every role, service_role included.
revoke execute on function public.business_report(uuid, timestamptz, int, text) from public, anon;
grant execute on function public.business_report(uuid, timestamptz, int, text) to authenticated, service_role;

-- The report and the trainer's calendar (O19) both read a workspace's bookings by start time;
-- until now only reminders had an index for that, and only on unreminded confirmed rows.
create index bookings_tenant_starts_idx on public.bookings (tenant_id, starts_at);
