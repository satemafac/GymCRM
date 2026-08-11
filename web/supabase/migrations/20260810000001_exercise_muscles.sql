-- Exercise anatomy: which muscles each movement works.
--
-- Client feedback (2026-08-10 demo): he wants what Hevy does — an exercise opens to a
-- muscle diagram rather than a full video. "It won't be a full like YouTube video, it'll
-- just be like a muscle diagram showing how the exercise looks."
--
-- We store the muscles as data and draw ONE reusable body map from it, rather than
-- licensing 127 per-exercise anatomical renders. Every exercise the trainer adds later
-- gets the same treatment for free. `video_url` stays as the optional "How to" deep dive.
--
-- The vocabulary is mirrored in web/src/lib/muscles.ts; the check constraint below is what
-- keeps the two from drifting — an unknown value fails loudly at write time instead of
-- silently rendering an unlit diagram.

alter table public.exercises
  add column if not exists primary_muscles   text[] not null default '{}',
  add column if not exists secondary_muscles text[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'exercises_muscles_known'
  ) then
    alter table public.exercises
      add constraint exercises_muscles_known check (
        primary_muscles <@ array[
          'chest','front_delts','side_delts','rear_delts','traps','upper_back','lats',
          'lower_back','biceps','triceps','forearms','abs','obliques','hip_flexors',
          'glutes','quads','hamstrings','adductors','abductors','calves','full_body'
        ]::text[]
        and secondary_muscles <@ array[
          'chest','front_delts','side_delts','rear_delts','traps','upper_back','lats',
          'lower_back','biceps','triceps','forearms','abs','obliques','hip_flexors',
          'glutes','quads','hamstrings','adductors','abductors','calves','full_body'
        ]::text[]
      );
  end if;
end $$;

-- The curated library, now carrying its anatomy. This is the single source of truth for
-- both the backfill below and seed_exercise_library() — the name/category pairs are
-- exactly the 127 the original seed inserted.
create or replace function public._exercise_seed_muscles()
returns table (category text, name text, primary_muscles text[], secondary_muscles text[])
language sql
immutable
set search_path = ''
as $$
  values
      ('Upper Body', 'Barbell bench press', array['chest']::text[], array['triceps','front_delts']::text[]),
      ('Upper Body', 'Incline DB bench', array['chest']::text[], array['front_delts','triceps']::text[]),
      ('Upper Body', 'SA incline bench', array['chest']::text[], array['front_delts','triceps','obliques']::text[]),
      ('Upper Body', 'Hex press', array['chest']::text[], array['triceps','front_delts']::text[]),
      ('Upper Body', 'Chest fly', array['chest']::text[], array['front_delts']::text[]),
      ('Upper Body', 'Cable delt fly', array['rear_delts']::text[], array['upper_back','side_delts']::text[]),
      ('Upper Body', 'High pull', array['traps','side_delts']::text[], array['upper_back','biceps']::text[]),
      ('Upper Body', 'Hang clean', array['traps','quads']::text[], array['glutes','upper_back','hamstrings','front_delts']::text[]),
      ('Upper Body', 'Machine row', array['upper_back','lats']::text[], array['biceps','rear_delts']::text[]),
      ('Upper Body', 'SA DB row', array['lats']::text[], array['upper_back','biceps','rear_delts']::text[]),
      ('Upper Body', 'SA cable row', array['lats']::text[], array['upper_back','biceps','rear_delts']::text[]),
      ('Upper Body', 'Renegade row', array['lats']::text[], array['abs','upper_back','biceps','obliques']::text[]),
      ('Upper Body', 'Inverted row', array['upper_back']::text[], array['lats','biceps','rear_delts']::text[]),
      ('Upper Body', 'Skullcrusher', array['triceps']::text[], '{}'::text[]),
      ('Upper Body', 'Rev skullcrusher', array['triceps']::text[], '{}'::text[]),
      ('Upper Body', 'Tri kickback', array['triceps']::text[], '{}'::text[]),
      ('Upper Body', 'Tri ext', array['triceps']::text[], '{}'::text[]),
      ('Upper Body', 'Push up variations', array['chest']::text[], array['triceps','front_delts','abs']::text[]),
      ('Upper Body', 'Pull up variations', array['lats']::text[], array['biceps','upper_back','forearms']::text[]),
      ('Upper Body', 'Chin up variations', array['lats']::text[], array['biceps','upper_back']::text[]),
      ('Upper Body', 'Lat pulldown', array['lats']::text[], array['biceps','upper_back']::text[]),
      ('Upper Body', 'Preacher curls', array['biceps']::text[], array['forearms']::text[]),
      ('Upper Body', 'Concentration curl', array['biceps']::text[], array['forearms']::text[]),
      ('Upper Body', 'DB curl variation', array['biceps']::text[], array['forearms']::text[]),
      ('Upper Body', 'Shrug variation', array['traps']::text[], array['forearms']::text[]),
      ('Upper Body', 'Front/lat raise', array['front_delts','side_delts']::text[], array['traps']::text[]),
      ('Upper Body', 'ITYA', array['upper_back','rear_delts']::text[], array['traps']::text[]),
      ('Upper Body', 'Facepull + raise', array['rear_delts']::text[], array['upper_back','traps']::text[]),
      ('Upper Body', 'Shoulder press variations', array['front_delts','side_delts']::text[], array['triceps','traps']::text[]),
      ('Upper Body', 'Battle rope', array['front_delts']::text[], array['forearms','abs']::text[]),
      ('Lower Body', 'Barbell squat', array['quads','glutes']::text[], array['hamstrings','lower_back','abs']::text[]),
      ('Lower Body', 'Pendulum lunge', array['quads','glutes']::text[], array['hamstrings','adductors']::text[]),
      ('Lower Body', 'Lateral lunge', array['adductors','quads']::text[], array['glutes','abductors']::text[]),
      ('Lower Body', 'Walking lunge', array['quads','glutes']::text[], array['hamstrings','adductors']::text[]),
      ('Lower Body', 'reverse lunge', array['quads','glutes']::text[], array['hamstrings']::text[]),
      ('Lower Body', 'step up', array['quads','glutes']::text[], array['hamstrings','calves']::text[]),
      ('Lower Body', 'Step up w/ knee drive', array['quads','glutes']::text[], array['hip_flexors','calves']::text[]),
      ('Lower Body', 'Step up knee drive rev lunge', array['quads','glutes']::text[], array['hip_flexors','hamstrings']::text[]),
      ('Lower Body', 'SB ham curl', array['hamstrings']::text[], array['glutes','abs']::text[]),
      ('Lower Body', 'Nordic ham curl', array['hamstrings']::text[], array['glutes','calves']::text[]),
      ('Lower Body', 'SL SB ham curl', array['hamstrings']::text[], array['glutes','abs']::text[]),
      ('Lower Body', 'Ham curl machine (1,1,2)', array['hamstrings']::text[], array['calves']::text[]),
      ('Lower Body', 'Leg ext', array['quads']::text[], '{}'::text[]),
      ('Lower Body', 'Calf raise', array['calves']::text[], '{}'::text[]),
      ('Lower Body', 'Squat jump', array['quads','glutes']::text[], array['calves','hamstrings']::text[]),
      ('Lower Body', 'Wall sit', array['quads']::text[], array['glutes']::text[]),
      ('Lower Body', 'Hip adductor/abductor', array['adductors','abductors']::text[], array['glutes']::text[]),
      ('Lower Body', 'Goblet squat', array['quads','glutes']::text[], array['abs','adductors']::text[]),
      ('Lower Body', 'Deadlift', array['hamstrings','glutes','lower_back']::text[], array['traps','quads','forearms','lats']::text[]),
      ('Lower Body', 'RDL', array['hamstrings','glutes']::text[], array['lower_back','forearms']::text[]),
      ('Lower Body', 'SL RDL', array['hamstrings','glutes']::text[], array['lower_back','abs']::text[]),
      ('Lower Body', 'B stance RDL', array['hamstrings','glutes']::text[], array['lower_back']::text[]),
      ('Lower Body', 'Straight leg RDL', array['hamstrings']::text[], array['glutes','lower_back']::text[]),
      ('Lower Body', 'Hammy walkouts', array['hamstrings']::text[], array['glutes','abs']::text[]),
      ('Lower Body', 'Glute bridge', array['glutes']::text[], array['hamstrings']::text[]),
      ('Lower Body', 'Banded hip thrusts', array['glutes']::text[], array['hamstrings','abductors']::text[]),
      ('Lower Body', 'Split squat', array['quads','glutes']::text[], array['hamstrings','adductors']::text[]),
      ('Lower Body', 'Bulg split squat complex', array['quads','glutes']::text[], array['hamstrings','adductors']::text[]),
      ('Lower Body', 'Sled', array['quads','glutes']::text[], array['calves','hamstrings']::text[]),
      ('Lower Body', 'SL squat', array['quads','glutes']::text[], array['hamstrings','abs']::text[]),
      ('Core', 'Decline medball OH toss', array['abs']::text[], array['obliques','front_delts']::text[]),
      ('Core', 'Deadbug', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Deadbug iso', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Paloff rot variations', array['obliques']::text[], array['abs']::text[]),
      ('Core', 'Rockies', array['obliques']::text[], array['abs']::text[]),
      ('Core', 'Plank variations', array['abs']::text[], array['obliques','front_delts','glutes']::text[]),
      ('Core', 'Bracing', array['abs']::text[], array['obliques']::text[]),
      ('Core', 'KB drag', array['abs']::text[], array['obliques','front_delts']::text[]),
      ('Core', 'Toe touches', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Russian twists', array['obliques']::text[], array['abs']::text[]),
      ('Core', 'SA farmers march', array['abs','obliques']::text[], array['forearms','traps']::text[]),
      ('Core', 'Farmers carry', array['forearms','traps']::text[], array['abs','obliques']::text[]),
      ('Core', 'KB around the world', array['obliques']::text[], array['abs','front_delts']::text[]),
      ('Core', 'Bird dog variations', array['abs','lower_back']::text[], array['glutes']::text[]),
      ('Core', '6 inches', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Flutter kicks', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Scissor kicks', array['abs']::text[], array['hip_flexors','adductors']::text[]),
      ('Core', 'Windshield wipers', array['obliques']::text[], array['abs']::text[]),
      ('Core', 'Leg raises', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Side bends', array['obliques']::text[], '{}'::text[]),
      ('Core', 'Rollouts', array['abs']::text[], array['lats','front_delts']::text[]),
      ('Core', 'Ball crunch', array['abs']::text[], '{}'::text[]),
      ('Core', 'Rev crunch', array['abs']::text[], array['hip_flexors']::text[]),
      ('Core', 'Woodchop', array['obliques']::text[], array['abs','front_delts']::text[]),
      ('Core', 'Bicycle crunches', array['obliques']::text[], array['abs','hip_flexors']::text[]),
      ('Core', 'Frog sit ups', array['abs']::text[], array['hip_flexors','adductors']::text[]),
      ('Core', 'Rev hyper', array['lower_back','glutes']::text[], array['hamstrings']::text[]),
      ('Core', 'Superman', array['lower_back']::text[], array['glutes','upper_back']::text[]),
      ('Core', 'Plank shoulder tap', array['abs']::text[], array['obliques','front_delts']::text[]),
      ('Core', 'Copenhagen', array['adductors']::text[], array['obliques','abs']::text[]),
      ('Cardio', 'Bike', array['quads']::text[], array['glutes','calves','hamstrings']::text[]),
      ('Cardio', 'Stairmaster', array['quads','glutes']::text[], array['calves','hamstrings']::text[]),
      ('Cardio', 'Treadmill', array['quads','hamstrings']::text[], array['calves','glutes']::text[]),
      ('Cardio', 'Sprints', array['hamstrings','quads']::text[], array['glutes','calves']::text[]),
      ('Cardio', 'Tempo runs', array['quads','hamstrings']::text[], array['calves','glutes']::text[]),
      ('Cardio', 'Redlight greenlight', array['quads']::text[], array['glutes','calves']::text[]),
      ('Cardio', 'Sled push', array['quads','glutes']::text[], array['calves','hamstrings']::text[]),
      ('Cardio', 'Jump rope', array['calves']::text[], array['quads','forearms']::text[]),
      ('Cardio', 'Burpee', array['full_body']::text[], array['chest','quads','abs']::text[]),
      ('Mobility', 'World''s greatest', array['hip_flexors']::text[], array['adductors','hamstrings','upper_back']::text[]),
      ('Mobility', 'Wall slides', array['upper_back']::text[], array['rear_delts','traps']::text[]),
      ('Mobility', 'Adductor rockbacks', array['adductors']::text[], array['hip_flexors']::text[]),
      ('Mobility', 'Cossack squats', array['adductors']::text[], array['quads','glutes','abductors']::text[]),
      ('Mobility', '90/90', array['hip_flexors']::text[], array['glutes','adductors']::text[]),
      ('Mobility', 'Lumbar rotations', array['lower_back']::text[], array['obliques']::text[]),
      ('Mobility', 'Knee drops', array['hip_flexors']::text[], array['obliques','lower_back']::text[]),
      ('Mobility', 'Ankle rotations', array['calves']::text[], '{}'::text[]),
      ('Mobility', 'Squat mobility', array['hip_flexors']::text[], array['adductors','quads','calves']::text[]),
      ('Mobility', 'Cat cow', array['lower_back']::text[], array['abs','upper_back']::text[]),
      ('Mobility', 'Downward dog to cobra', array['hamstrings']::text[], array['lats','lower_back','calves']::text[]),
      ('Mobility', 'Pigeon', array['glutes']::text[], array['hip_flexors']::text[]),
      ('Mobility', 'Figure 4', array['glutes']::text[], array['hip_flexors']::text[]),
      ('Mobility', 'Thread the needle', array['upper_back']::text[], array['rear_delts','lats']::text[]),
      ('Mobility', 'KB windmills', array['obliques']::text[], array['hamstrings','front_delts','adductors']::text[]),
      ('Mobility', 'Leg raise over KB', array['hip_flexors']::text[], array['abs','adductors']::text[]),
      ('Mobility', 'Lat leg swings', array['adductors']::text[], array['abductors','hip_flexors']::text[]),
      ('Stability', 'Split stance iso', array['quads','glutes']::text[], array['abs']::text[]),
      ('Stability', 'Calf raise iso', array['calves']::text[], '{}'::text[]),
      ('Stability', 'Renegade row', array['lats']::text[], array['abs','upper_back','biceps']::text[]),
      ('Stability', 'SL stand with manipulation', array['glutes']::text[], array['abs','calves','abductors']::text[]),
      ('Stability', 'High plank position', array['abs']::text[], array['front_delts','glutes']::text[]),
      ('Stability', 'Heel to toe walking', array['calves']::text[], array['abs']::text[]),
      ('Stability', 'KB stability series', array['front_delts']::text[], array['abs','forearms']::text[]),
      ('Stability', 'SB push up', array['chest']::text[], array['abs','triceps','front_delts']::text[]),
      ('Stability', 'SB squat', array['quads']::text[], array['glutes','abs']::text[]),
      ('Stability', 'SB plank', array['abs']::text[], array['obliques','front_delts']::text[]),
      ('Stability', 'Any iso', array['full_body']::text[], '{}'::text[])$$;

revoke execute on function public._exercise_seed_muscles() from public, anon, authenticated;

-- Backfill tenants that already ran the seed (prod has the trainer's 127).
update public.exercises e
   set primary_muscles   = s.primary_muscles,
       secondary_muscles = s.secondary_muscles,
       updated_at        = now()
  from public._exercise_seed_muscles() s
 where e.is_seeded
   and e.name = s.name
   and e.category = s.category
   and e.primary_muscles = '{}';

-- Fresh seeds get the anatomy in the same insert. Seeding now reads the library from the
-- helper above, so the exercise list lives in exactly one place.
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
      tenant_id, name, category, primary_muscles, secondary_muscles, is_seeded
    )
    select _tenant, s.name, s.category, s.primary_muscles, s.secondary_muscles, true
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
