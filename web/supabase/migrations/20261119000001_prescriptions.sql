-- What a workout row can prescribe beyond sets × reps (O9, step 1).
--
-- His periodization spec (2026-11-12, docs/periodization-spec.md) writes three things on every row
-- that a workout_template_items row could not hold: a TEMPO (E-P-C-P — eccentric seconds, bottom
-- pause, concentric seconds, top pause; X for explosive), an INTENSITY as a percentage of the
-- client's max, and a target RPE. Every model in it needs all three, and they are useful to him
-- now, by hand, before any engine writes them. The primary/accessory tier waits for the engine:
-- nothing reads it before then, and its rule for accessories is one of his open questions (§5.2).
--
-- Stored canonical, so every screen and the engine read one form: tempo as "3-1-X-0" (the app
-- also accepts "31x0" and writes it out), intensity in percent (72.5, not 0.725), RPE in half
-- points (8.5 is a real target; 8.3 is not).

alter table public.workout_template_items
  add column tempo text,
  add column intensity_pct numeric(4, 1),
  add column rpe numeric(3, 1),
  add constraint workout_template_items_tempo_shape
    check (tempo ~ '^[0-9X]-[0-9X]-[0-9X]-[0-9X]$'),
  add constraint workout_template_items_intensity_range
    check (intensity_pct > 0 and intensity_pct <= 100),
  add constraint workout_template_items_rpe_range
    check (rpe >= 1 and rpe <= 10 and rpe * 2 = trunc(rpe * 2));

-- Every copy goes through here — a library workout duplicated, put on a program day
-- (program_add_workout), or copied into a client's calendar (assign_program) — and the column
-- list is explicit, so without this a program's percentages would vanish on the way to the client.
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
     tempo, intensity_pct, rpe, notes)
  select i.tenant_id, new_id, i.exercise_id, i.position, i.group_label, i.sets, i.reps, i.weight,
         i.rest_seconds, i.tempo, i.intensity_pct, i.rpe, i.notes
    from public.workout_template_items i
   where i.template_id = src.id;

  return new_id;
end;
$$;

-- A percentage becomes a weight only against the client's max, which the app estimates from what
-- they logged (Epley, as lib/exercise-stats.ts does for the exercise page's chart). Per exercise,
-- the best estimate from the last 90 days:
--   * the BEST, not the latest — Epley assumes a set taken near failure, so a deload day's 5 reps
--     at 60% would estimate a max 30% light and prescribe accordingly;
--   * the last 90 days — after a layoff, a max from the spring is not a safe number to load from;
--   * working sets only, completed, with a weight and at least one rep: a warm-up is not an effort,
--     and a weight logged without reps (or a failed rep) is not evidence of a max;
--   * never the workout being shown, so the target does not move as they log it.
-- Worked out here rather than in the app: 90 days of one client's sets passes the 1000-row read
-- cap (supabase/config.toml) at about three sessions a week. SECURITY INVOKER: RLS decides whose
-- sets the caller can see — a client their own, staff their studio's.
create function public.estimated_maxes(
  _tenant uuid,
  _client uuid,
  _exercises uuid[],
  _exclude_assignment uuid default null
)
returns table (exercise_id uuid, max_kg numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.exercise_id,
         round(max(case when s.reps = 1 then s.weight_kg
                        else s.weight_kg * (1 + s.reps / 30.0) end), 2)
    from public.logged_sets s
    join public.workout_assignments a on a.id = s.assignment_id
   where s.tenant_id = _tenant
     and a.client_id = _client
     and s.exercise_id = any (_exercises)
     and s.completed
     and s.set_type <> 'warmup'
     and s.weight_kg > 0
     and s.reps >= 1
     and s.performed_at >= now() - interval '90 days'
     and s.assignment_id is distinct from _exclude_assignment
   group by s.exercise_id;
$$;

revoke execute on function public.estimated_maxes(uuid, uuid, uuid[], uuid) from public, anon;
grant execute on function public.estimated_maxes(uuid, uuid, uuid[], uuid) to authenticated, service_role;
