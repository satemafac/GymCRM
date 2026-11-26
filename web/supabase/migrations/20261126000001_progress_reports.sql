-- Progress reports for online clients (O31, his reply of 2026-11-25): "a feature or structure that
-- allows me to easily send progress reports to clients every 3–4 months based on their workout
-- history", and "in addition to measurements, I would like to show strength increases (for example,
-- displaying a progression from a 135 lb bench press to 200 lbs over 4 months)". In-person clients
-- stay on his spreadsheet, which has its own report; this is for the clients who train in the app.
--
--   progress_reports — one row per report SENT: the client, the period, the trainer's note. The
--     numbers are not stored: they are worked out from the client's own history for that period
--     whenever the report is opened, so a report is always the truth about its months. The client
--     (or their guardian) reads theirs; staff send and read their workspace's.
--
--   progress_report_data — the report's numbers for a client and a period, as one jsonb value:
--     workouts completed of those scheduled; the six lifts they trained most, with the top weight and
--     the best estimated max (Epley, as the exercise chart and estimated_maxes use) per month; and
--     every NUMBER answered in their check-ins (weight, waist, body fat — whatever he asks), first
--     and latest. Worked out here, not in the app: four months of one client's sets pass the 1000-row
--     read cap. SECURITY INVOKER, so RLS decides whose history the caller can see. Days and months
--     are the studio's (its first active location's zone), as everywhere else.
--
--   progress_reports_due — Today's "Progress reports due": app clients (not in person) who trained
--     in the last 45 days and have not had a report in 90 — or, never sent one, whose first logged
--     workout is 90 days old. Staff-only, one row per client.

alter type public.notification_type add value if not exists 'progress_report';

create table public.progress_reports (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  client_id    uuid not null references public.profiles (id) on delete cascade,
  period_from  date not null,
  period_to    date not null,
  note         text,
  sent_by      uuid references public.profiles (id) on delete set null default public.current_profile_id(),
  sent_at      timestamptz not null default now(),
  constraint progress_reports_period check (period_from <= period_to and period_to - period_from <= 366),
  constraint progress_reports_note_length check (note is null or length(note) <= 2000)
);

create index progress_reports_client_idx on public.progress_reports (tenant_id, client_id, sent_at desc);

alter table public.progress_reports enable row level security;

create policy progress_reports_select on public.progress_reports for select to authenticated
  using (public.manages_client(client_id)
         or public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[]));
-- Staff send one, and only about a client on their own roster.
create policy progress_reports_insert on public.progress_reports for insert to authenticated
  with check (
    public.has_tenant_role(tenant_id, array['owner','trainer','admin']::public.app_role[])
    and exists (
      select 1 from public.tenant_members m
       where m.tenant_id = progress_reports.tenant_id and m.user_id = progress_reports.client_id
         and m.role = 'client' and m.status = 'active'
    )
  );

-- Default privileges are revoked in this project: name every role, service_role included. A sent
-- report is a record; nobody edits one.
grant select, insert on public.progress_reports to authenticated;
grant select, insert, update, delete on public.progress_reports to service_role;

create function public.progress_report_data(_tenant uuid, _client uuid, _from date, _to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (
    select coalesce(
      (select l.timezone from public.locations l
        where l.tenant_id = _tenant and l.is_active order by l.created_at limit 1),
      'America/New_York') as zone
  ),
  sets as (
    select s.exercise_id, s.assignment_id, s.weight_kg, s.reps,
           (s.performed_at at time zone (select zone from tz))::date as day
      from public.logged_sets s
      join public.workout_assignments a on a.id = s.assignment_id
     where s.tenant_id = _tenant
       and a.client_id = _client
       and s.completed
       and s.set_type <> 'warmup'
       and s.weight_kg > 0
       and s.reps >= 1
       and (s.performed_at at time zone (select zone from tz))::date between _from and _to
  ),
  top_lifts as (
    select s.exercise_id, e.name,
           count(distinct s.assignment_id) as sessions,
           count(*) as set_count
      from sets s
      join public.exercises e on e.id = s.exercise_id
     group by s.exercise_id, e.name
     order by count(distinct s.assignment_id) desc, count(*) desc, e.name
     limit 6
  ),
  monthly as (
    select s.exercise_id,
           to_char(s.day, 'YYYY-MM') as month,
           max(s.weight_kg) as best_kg,
           max(case when s.reps = 1 then s.weight_kg else s.weight_kg * (1 + s.reps / 30.0) end) as e1rm_kg
      from sets s
     where s.exercise_id in (select t.exercise_id from top_lifts t)
     group by s.exercise_id, to_char(s.day, 'YYYY-MM')
  ),
  answers as (
    select ans.prompt, ans.number_value as v, c.submitted_at as at
      from public.check_in_answers ans
      join public.check_ins c on c.id = ans.check_in_id
     where c.tenant_id = _tenant
       and c.client_id = _client
       and c.submitted_at is not null
       and ans.type = 'number'
       and ans.number_value is not null
       and (c.submitted_at at time zone (select zone from tz))::date between _from and _to
  ),
  measures as (
    select a.prompt,
           (array_agg(a.v order by a.at))[1] as first_value,
           min(a.at) as first_at,
           (array_agg(a.v order by a.at desc))[1] as last_value,
           max(a.at) as last_at,
           count(*) as answers
      from answers a
     group by a.prompt
  )
  select jsonb_build_object(
    'workouts', (
      select jsonb_build_object(
        'completed', count(*) filter (
          where a.status = 'completed'
            and (a.completed_at at time zone (select zone from tz))::date between _from and _to),
        'scheduled', count(*) filter (where a.scheduled_on between _from and _to))
        from public.workout_assignments a
       where a.tenant_id = _tenant and a.client_id = _client
    ),
    'lifts', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'exercise_id', t.exercise_id,
                 'name', t.name,
                 'sessions', t.sessions,
                 'months', (
                   select jsonb_agg(jsonb_build_object(
                            'month', m.month,
                            'best_kg', round(m.best_kg, 2),
                            'e1rm_kg', round(m.e1rm_kg, 2)) order by m.month)
                     from monthly m where m.exercise_id = t.exercise_id))
               order by t.sessions desc, t.set_count desc, t.name)
        from top_lifts t), '[]'::jsonb),
    'measures', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'prompt', m.prompt,
                 'first', m.first_value, 'first_on', (m.first_at at time zone (select zone from tz))::date,
                 'last', m.last_value, 'last_on', (m.last_at at time zone (select zone from tz))::date,
                 'answers', m.answers)
               order by m.first_at, m.prompt)
        from measures m), '[]'::jsonb)
  )
$$;

revoke execute on function public.progress_report_data(uuid, uuid, date, date) from public, anon;
grant execute on function public.progress_report_data(uuid, uuid, date, date) to authenticated, service_role;

create function public.progress_reports_due(_tenant uuid, _today date)
returns table (client_id uuid, last_sent_on date, first_trained_on date)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (
    select coalesce(
      (select l.timezone from public.locations l
        where l.tenant_id = _tenant and l.is_active order by l.created_at limit 1),
      'America/New_York') as zone
  ),
  roster as (
    select m.user_id
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id
     where m.tenant_id = _tenant and m.role = 'client' and m.status = 'active'
       and p.client_type is distinct from 'in_person'
       and public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
  ),
  trained as (
    select a.client_id,
           min((s.performed_at at time zone (select zone from tz))::date) as first_on,
           max((s.performed_at at time zone (select zone from tz))::date) as last_on
      from public.logged_sets s
      join public.workout_assignments a on a.id = s.assignment_id
     where s.tenant_id = _tenant and s.completed
       and a.client_id in (select r.user_id from roster r)
     group by a.client_id
  ),
  sent as (
    select r.client_id, max((r.sent_at at time zone (select zone from tz))::date) as last_on
      from public.progress_reports r
     where r.tenant_id = _tenant
     group by r.client_id
  )
  select t.client_id, s.last_on, t.first_on
    from trained t
    left join sent s on s.client_id = t.client_id
   where t.last_on >= _today - 45
     and coalesce(s.last_on, t.first_on) <= _today - 90
$$;

revoke execute on function public.progress_reports_due(uuid, date) from public, anon;
grant execute on function public.progress_reports_due(uuid, date) to authenticated, service_role;
