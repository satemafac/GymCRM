-- Core and Stability become one category, "Core/Stability"; "Performance" joins the list.
--
-- Terrence, by text on 2026-10-07 (O2): merge Core and Stability, and add a Performance
-- category for broad jumps, sprints and the like. Performance needs no data — it is a new
-- option in the app (lib/exercise-categories.ts), and which exercises move into it is his call
-- (meeting open question 6). The merge is the database's job, and it is not a rename:
--
--   `exercises` is unique on (tenant, name, category), so a workspace with "Plank" under BOTH
--   Core and Stability cannot simply relabel both. One survives; every workout row and every
--   logged set pointing at the other has to be re-pointed first (both references are
--   `on delete restrict`, rightly — they are his clients' history), and anything only the
--   loser had — a demo video, a muscle map — must not be thrown away with it.
--
-- The seed library has no such pair (checked: Core 30 + Stability 12, no shared name), so a new
-- workspace still gets all 128. His own workspace has had a month of hand-added exercises, so
-- the merge assumes nothing and handles the collision in general.
--
-- Written as a function rather than a one-off block, because it is not one-off: the
-- 500-exercise library (O3) arrives with its own categories, and "merge these two categories"
-- is a screen a trainer will eventually want. It is tested (verify:categories), not just run.

create or replace function public.merge_exercise_categories(
  _tenant uuid,      -- one workspace, or null for every workspace
  _from   text[],    -- the categories being retired
  _into   text       -- the category they become
)
returns table (merged integer, recategorised integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _losers  uuid[];
  _keepers uuid[];
  _moved   integer;
begin
  if _into is null or btrim(_into) = '' then
    raise exception 'a category to merge into is required';
  end if;

  -- One survivor per (workspace, name) across the retiring categories and the target. Ranked
  -- so the row that matters most survives: an active one over an archived one, then the one
  -- with the most history and programming attached, then the one with a demo video, then the
  -- oldest — the original, not the accidental second copy.
  with cands as (
    select e.id, e.tenant_id, e.name, e.is_active, e.video_url, e.created_at,
           (select count(*) from public.logged_sets s where s.exercise_id = e.id)
         + (select count(*) from public.workout_template_items i where i.exercise_id = e.id) as refs
      from public.exercises e
     where (_tenant is null or e.tenant_id = _tenant)
       and (e.category = any (_from) or e.category = _into)
  ),
  ranked as (
    select c.id,
           first_value(c.id) over (
             partition by c.tenant_id, c.name
             order by c.is_active desc, c.refs desc, (c.video_url is not null) desc, c.created_at, c.id
           ) as keeper
      from cands c
  )
  select coalesce(array_agg(r.id), '{}'), coalesce(array_agg(r.keeper), '{}')
    into _losers, _keepers
    from ranked r
   where r.id <> r.keeper;

  if cardinality(_losers) > 0 then
    -- What only a loser had comes across: its video, its note, and its muscle map if the
    -- survivor was never mapped. The map moves as a pair, primary and secondary together, so a
    -- muscle can never end up listed as both.
    update public.exercises k
       set video_url = coalesce(k.video_url, l.video_url),
           notes = coalesce(k.notes, l.notes),
           primary_muscles = case when cardinality(k.primary_muscles) = 0 then l.primary_muscles else k.primary_muscles end,
           secondary_muscles = case when cardinality(k.primary_muscles) = 0 then l.secondary_muscles else k.secondary_muscles end,
           updated_at = now()
      from (
        select distinct on (m.keeper) m.keeper, x.video_url, x.notes, x.primary_muscles, x.secondary_muscles
          from unnest(_losers, _keepers) as m (loser, keeper)
          join public.exercises x on x.id = m.loser
         order by m.keeper, (x.video_url is not null) desc, cardinality(x.primary_muscles) desc, x.created_at
      ) l
     where k.id = l.keeper;

    update public.workout_template_items i
       set exercise_id = m.keeper
      from unnest(_losers, _keepers) as m (loser, keeper)
     where i.exercise_id = m.loser;

    update public.logged_sets s
       set exercise_id = m.keeper
      from unnest(_losers, _keepers) as m (loser, keeper)
     where s.exercise_id = m.loser;

    delete from public.exercises e
     using unnest(_losers) as l (id)
     where e.id = l.id;
  end if;

  -- With at most one row per name left, relabelling cannot collide.
  update public.exercises e
     set category = _into,
         updated_at = now()
   where (_tenant is null or e.tenant_id = _tenant)
     and e.category = any (_from);
  get diagnostics _moved = row_count;

  return query select cardinality(_losers), _moved;
end;
$$;

-- Not a trainer-facing call yet: it rewrites history-bearing references across a workspace. A
-- screen that offers it later grants it to `authenticated` behind a staff check, the way
-- seed_exercise_library does.
revoke execute on function public.merge_exercise_categories(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.merge_exercise_categories(uuid, text[], text) to service_role;

-- Every workspace, now.
select * from public.merge_exercise_categories(null, array['Core', 'Stability'], 'Core/Stability');

-- New workspaces get the merged category too. The curated seed list keeps the categories it
-- was written with (later migrations match seeded rows by them); the seeder maps them on the
-- way in, so there is one place that knows Core and Stability are now one thing.
create or replace function public._exercise_category(_category text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when _category in ('Core', 'Stability') then 'Core/Stability' else _category end
$$;

revoke execute on function public._exercise_category(text) from public, anon, authenticated;

create or replace function public.seed_exercise_library(_tenant uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _added integer;
begin
  if not public.has_tenant_role(_tenant, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  with seeded as (
    insert into public.exercises (
      tenant_id, name, category, primary_muscles, secondary_muscles, video_url, is_seeded
    )
    select _tenant, s.name, public._exercise_category(s.category), s.primary_muscles,
           s.secondary_muscles, s.video_url, true
    from public._exercise_seed_muscles() s
    on conflict (tenant_id, name, category) do nothing
    returning 1
  )
  select count(*) into _added from seeded;

  return _added;
end;
$$;

revoke execute on function public.seed_exercise_library(uuid) from public, anon;
grant execute on function public.seed_exercise_library(uuid) to authenticated, service_role;
