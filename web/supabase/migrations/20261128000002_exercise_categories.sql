-- The categories a workspace's exercises are filed under, as one value.
--
-- The exercise page's category picker used to read every exercise's category with one select
-- and take the distinct ones in the app. PostgREST stops a response at 1000 rows (max_rows) and
-- says nothing, and his workspace was at 665 exercises with 500 more on the way in his v2
-- library: past 1000, a category of his own filed only on the rows after the cut would drop
-- out of the picker, and re-saving an exercise under it would mean typing it again. Here the
-- distinct list is worked out in the database and comes back as a single text[], which no row
-- cap can shorten.
--
-- SECURITY INVOKER, so exercises_select decides which rows are read, exactly as the select
-- it replaces did. Archived exercises count: an archived exercise is still filed somewhere.
-- The app puts the standard categories first and sorts the rest (categoryOptions), so the
-- order here does not matter.
create function public.exercise_categories(_tenant uuid)
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(distinct e.category), '{}'::text[])
    from public.exercises e
   where e.tenant_id = _tenant
$$;

-- Default privileges are revoked in this project: name every role, service_role included.
revoke execute on function public.exercise_categories(uuid) from public, anon;
grant execute on function public.exercise_categories(uuid) to authenticated, service_role;
