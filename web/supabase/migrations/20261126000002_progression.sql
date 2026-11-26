-- Programs that progress themselves (O9). He writes week 1 of a program and picks a model; the app
-- (lib/periodization.ts, held to his tables by verify:periodization) works out every week's numbers,
-- and this writes them: weeks 2–N become copies of week 1, and every row in every week gets its
-- week's sets, reps, % of max, RPE, rest and tempo. His spec and answers: docs/periodization-spec.md.
--
--   workout_template_items.tier — 'primary' (the compound lifts the tables are written for) or
--     'accessory' ("10–15% lighter, 2–4 more reps", his answer 4). Primary unless he says otherwise.
--     Carried by copy_workout_template like every other column of a row.
--
--   apply_progression — the write, in one transaction: anything it cannot do, it does none of.
--     The plan comes from the app's engine as jsonb ([{week, slot, primary, accessory}], one cell
--     per week per training day); a row's check constraints still decide what is valid. SECURITY
--     INVOKER: the program's own policies decide who may change it, and the staff check says so
--     plainly. Weeks 2 onward are REPLACED. Clients already on the program are not touched: they
--     have their own copies (20261012000001), so a new progression reaches only new enrolments.

alter table public.workout_template_items
  add column if not exists tier text not null default 'primary',
  add constraint workout_template_items_tier check (tier in ('primary', 'accessory'));

create or replace function public.copy_workout_template(_template uuid, _name text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  src    public.workout_templates%rowtype;
  new_id uuid;
begin
  select * into src from public.workout_templates where id = _template;
  if not found then
    raise exception 'workout not found' using errcode = 'P0002';
  end if;

  -- A copy starts life in the library; callers that want it elsewhere (a programme day, a
  -- client's calendar) re-scope it in the same transaction.
  insert into public.workout_templates (tenant_id, name, notes, created_by)
  values (
    src.tenant_id,
    -- 120 is the name limit the app validates. "(copy)" goes on the end, so a long name loses
    -- its tail rather than the copy marker that tells the two apart.
    coalesce(nullif(btrim(_name), ''), left(src.name, 113) || ' (copy)'),
    src.notes,
    public.current_profile_id()
  )
  returning id into new_id;

  insert into public.workout_template_items
    (tenant_id, template_id, exercise_id, position, group_label, sets, reps, weight, rest_seconds,
     tempo, intensity_pct, rpe, tier, notes)
  select i.tenant_id, new_id, i.exercise_id, i.position, i.group_label, i.sets, i.reps, i.weight,
         i.rest_seconds, i.tempo, i.intensity_pct, i.rpe, i.tier, i.notes
    from public.workout_template_items i
   where i.template_id = src.id;

  return new_id;
end;
$$;

create function public.apply_progression(_program uuid, _plan jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p        public.programs%rowtype;
  weeks    integer;
  r        record;
  w        integer;
  tpl      uuid;
  made     integer := 0;
begin
  select * into p from public.programs where id = _program;
  if not found or p.kind <> 'calendar' then
    raise exception 'programme not found' using errcode = 'P0002';
  end if;
  if not public.has_tenant_role(p.tenant_id, array['owner','trainer','admin']::public.app_role[]) then
    raise exception 'not allowed';
  end if;

  select max((c ->> 'week')::integer) into weeks from jsonb_array_elements(_plan) c;
  if weeks is null or weeks < 1 then
    raise exception 'the plan is empty';
  end if;
  if weeks > p.weeks then
    raise exception 'the plan is longer than the programme';
  end if;
  if not exists (select 1 from public.program_workouts pw where pw.program_id = p.id and pw.week = 1) then
    raise exception 'put week 1''s workouts on the programme first';
  end if;

  -- Weeks 2 onward are replaced: deleting a programme day's workout takes its place with it.
  delete from public.workout_templates t
   using public.program_workouts pw
   where pw.template_id = t.id and pw.program_id = p.id and pw.week >= 2;

  for w in 2..weeks loop
    for r in
      select pw.day, pw.position, pw.template_id, t.name
        from public.program_workouts pw
        join public.workout_templates t on t.id = pw.template_id
       where pw.program_id = p.id and pw.week = 1
       order by pw.day, pw.position
    loop
      tpl := public.copy_workout_template(r.template_id, r.name);
      update public.workout_templates set scope = 'program', program_id = p.id where id = tpl;
      insert into public.program_workouts (tenant_id, program_id, week, day, position, template_id)
      values (p.tenant_id, p.id, w, r.day, r.position, tpl);
      made := made + 1;
    end loop;
  end loop;

  -- Every row of every week gets its cell: the slot is the day's place among week 1's training
  -- days (0 = the first), which is how the engine numbers daily undulating's days.
  with slots as (
    select d.day, (dense_rank() over (order by d.day) - 1)::integer as slot
      from (select distinct pw.day from public.program_workouts pw where pw.program_id = p.id and pw.week = 1) d
  ),
  cells as (
    select (c ->> 'week')::integer as week, (c ->> 'slot')::integer as slot, c -> 'primary' as prim, c -> 'accessory' as acc
      from jsonb_array_elements(_plan) c
  ),
  targets as (
    select i.id as item_id, case when i.tier = 'accessory' then cl.acc else cl.prim end as rx
      from public.program_workouts pw
      join slots s on s.day = pw.day
      join cells cl on cl.week = pw.week and cl.slot = s.slot
      join public.workout_template_items i on i.template_id = pw.template_id
     where pw.program_id = p.id and pw.week <= weeks
  )
  update public.workout_template_items i
     set sets = (t.rx ->> 'sets')::integer,
         reps = t.rx ->> 'reps',
         intensity_pct = (t.rx ->> 'intensityPct')::numeric,
         rpe = (t.rx ->> 'rpe')::numeric,
         rest_seconds = (t.rx ->> 'restSeconds')::integer,
         tempo = t.rx ->> 'tempo'
    from targets t
   where i.id = t.item_id;

  return made;
end;
$$;

revoke execute on function public.apply_progression(uuid, jsonb) from public, anon;
grant execute on function public.apply_progression(uuid, jsonb) to authenticated, service_role;
