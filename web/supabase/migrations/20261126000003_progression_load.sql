-- Apply clears a row's fixed load (O9, found walking the engine on production, 2026-11-26).
--
-- A progression prescribes every row's load as a % of the client's max, week by week. A row copied
-- from a library workout still carried the weight typed there, so a block's week 8 read
-- "2 × 1 · 205" over "96% of max": one row, two loads, the fixed one wrong in every week
-- but the first. Apply now clears a weight that is a number ("205", "25s", "135 lb") and keeps one
-- that is a word ("bodyweight", "red band"), which names what to lift rather than how much.
-- Grants are unchanged by create or replace.

create or replace function public.apply_progression(_program uuid, _plan jsonb)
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
         tempo = t.rx ->> 'tempo',
         -- A number is a load, and the % of max is the load now; a word (bodyweight, a band) is kept.
         weight = case when i.weight ~ '^\s*[0-9]' then null else i.weight end
    from targets t
   where i.id = t.item_id;

  return made;
end;
$$;
