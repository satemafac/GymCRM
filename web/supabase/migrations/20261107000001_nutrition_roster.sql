-- The trainer's Nutrition tab (O18, his email of 2026-11-05): every client's logging at once,
-- rather than one client at a time on each client's page.
--
-- Why a function rather than a select: a roster reading every entry of the week would pass
-- PostgREST's 1000-row cap at about thirty clients logging five things a day, and the cap cuts
-- the result short without an error — the roster would quietly show people as not logging.
-- Here the days are added up in the database, and the roster gets one row per client: the last
-- day they logged anything, and their last seven days (ending on _today) with what each added
-- up to. Days with nothing logged are absent; the app fills them in.
--
-- SECURITY INVOKER, so food_logs_select decides what is summed, exactly as it does on a client's
-- page. On top of that the roster is staff-only: a client calling it gets nothing back, not
-- their own row, because it is not theirs to call.
--
-- _today is the studio's date, from the app (tenantToday), as everywhere else that reads a day.
create function public.nutrition_roster(_tenant uuid, _today date)
returns table (client_id uuid, last_logged_on date, days jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  with by_day as (
    select f.client_id,
           f.eaten_on,
           sum(f.calories)  as calories,
           sum(f.protein_g) as protein_g,
           sum(f.carbs_g)   as carbs_g,
           sum(f.fat_g)     as fat_g,
           count(*)::int    as entries
      from public.food_logs f
     where f.tenant_id = _tenant
       and f.eaten_on <= _today
       and public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[])
     group by f.client_id, f.eaten_on
  )
  select d.client_id,
         max(d.eaten_on) as last_logged_on,
         coalesce(
           jsonb_agg(
             jsonb_build_object(
               'day', d.eaten_on,
               'calories', d.calories,
               'protein', d.protein_g,
               'carbs', d.carbs_g,
               'fat', d.fat_g,
               'entries', d.entries
             ) order by d.eaten_on
           ) filter (where d.eaten_on > _today - 7),
           '[]'::jsonb
         ) as days
    from by_day d
   group by d.client_id
$$;

-- Default privileges are revoked in this project: name every role, service_role included.
revoke execute on function public.nutrition_roster(uuid, date) from public, anon;
grant execute on function public.nutrition_roster(uuid, date) to authenticated, service_role;
