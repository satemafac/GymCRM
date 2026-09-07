-- Round 2: Terrence's answers to the 15-question muscle map review.
--
-- He returned "Exercise Muscle Map Confirmation.xlsx" on 2026-08-30, answering all fifteen.
-- Same pattern as round 1: correct the rows in `exercises` for tenants that already seeded,
-- and redefine `_exercise_seed_muscles()` so a tenant seeding tomorrow gets the identical
-- answer. The two must never disagree.
--
-- Every update below is guarded on the OLD seeded value, so a trainer who has already edited
-- an exercise by hand keeps their version. His answer is the default, not an override.
--
-- CONFIRMED AS-IS, no change needed (his words): Bracing is "static abdominal bracing against
-- a wall or a rack"; KB drag is "plank drag through"; Redlight greenlight is a "reactive
-- sprint/agility game"; Leg raise over KB stays a hip-flexor drill ("I would like this to be a
-- hip flexor exercise over abs being primary"); Cable delt fly is "a crossover rear delt fly",
-- which is what we already had — the one most likely to have been wrong, and it was right.

-- 1. "Rockies" is ROCKY SIT-UPS. He sent a video rather than a description; the clip is titled
--    "ROCKY SIT UPS". Renamed so a client reading the library knows what it is, and abs join
--    obliques as primary — the twist is the point, but it is still a sit-up.
update public.exercises
   set name              = 'Rocky sit-ups',
       primary_muscles   = array['abs','obliques']::text[],
       secondary_muscles = array['hip_flexors']::text[],
       updated_at        = now()
 where is_seeded and name = 'Rockies' and category = 'Core'
   and primary_muscles = array['obliques']::text[]
   and secondary_muscles = array['abs']::text[];

-- His demo links, stored where clients already look for them. Only where the trainer has not
-- added one of their own.
update public.exercises
   set video_url = 'https://youtube.com/shorts/V5nsKpBvTpU', updated_at = now()
 where is_seeded and name = 'Rocky sit-ups' and category = 'Core' and video_url is null;

update public.exercises
   set video_url = 'https://youtu.be/hWrcGjjd9VU', updated_at = now()
 where is_seeded and name = 'Cable delt fly' and category = 'Upper Body' and video_url is null;

-- 2. "Full body conditioning. with different variations and patterns."
update public.exercises
   set primary_muscles   = array['full_body']::text[],
       secondary_muscles = array['front_delts','forearms','abs']::text[],
       updated_at        = now()
 where is_seeded and name = 'Battle rope' and category = 'Upper Body'
   and primary_muscles = array['front_delts']::text[];

-- 3. "Full body." A hang clean is not a shrug with legs.
update public.exercises
   set primary_muscles   = array['full_body']::text[],
       secondary_muscles = array['traps','quads','glutes','hamstrings']::text[],
       updated_at        = now()
 where is_seeded and name = 'Hang clean' and category = 'Upper Body'
   and primary_muscles = array['traps','quads']::text[];

-- 4. "For chin ups biceps are definitely co-primary."
update public.exercises
   set primary_muscles   = array['lats','biceps']::text[],
       secondary_muscles = array['upper_back']::text[],
       updated_at        = now()
 where is_seeded and name = 'Chin up variations' and category = 'Upper Body'
   and primary_muscles = array['lats']::text[];

-- 5. "Also called windshield wipers. Obliques and lower back are primary."
update public.exercises
   set primary_muscles   = array['obliques','lower_back']::text[],
       secondary_muscles = array['hip_flexors']::text[],
       updated_at        = now()
 where is_seeded and name = 'Knee drops' and category = 'Mobility'
   and primary_muscles = array['hip_flexors']::text[];

-- 6. "The point is the ankle/balance here." So calves and abductors lead, not glutes.
update public.exercises
   set primary_muscles   = array['calves','abductors']::text[],
       secondary_muscles = array['glutes','abs']::text[],
       updated_at        = now()
 where is_seeded and name = 'SL stand with manipulation' and category = 'Stability'
   and primary_muscles = array['glutes']::text[];

-- 7. "It can be all three of them. None are incorrect." So all three are primary.
update public.exercises
   set primary_muscles   = array['lower_back','glutes','hamstrings']::text[],
       secondary_muscles = '{}'::text[],
       updated_at        = now()
 where is_seeded and name = 'Rev hyper' and category = 'Core'
   and primary_muscles = array['lower_back','glutes']::text[];

-- 8. "KB stability series" is four movements: "kneeling windmill. Around the world. Bottoms up
--    carry. Single arm farmers march. These can be split into multiple different exercises."
--
--    THREE OF THE FOUR ARE ALREADY IN HIS LIBRARY, filed elsewhere — checking before adding is
--    what stopped this becoming the cross-category drift round 1 existed to fix:
--      · "Around the world"          → `KB around the world` (Core)
--      · "Single arm farmers march"  → `SA farmers march` (Core)
--      · "Kneeling windmill"         → `KB windmills` (Mobility), same family
--    Adding them again under Stability would have produced the same movement twice with two
--    different maps, which is precisely the defect that migration corrected.
--
--    Only `Bottoms up carry` is genuinely absent — a bottoms-up hold is not `Farmers carry`;
--    the load is inverted and the work is shoulder and grip stability, not carrying weight.
--
--    The series row itself is kept rather than deleted, because a template may already point at
--    it and deleting it would break that assignment. It now maps to full body, which is honest
--    for a mixed set; Terrence can retire it from the library once his templates name the parts.
update public.exercises
   set primary_muscles   = array['full_body']::text[],
       secondary_muscles = array['abs','forearms']::text[],
       updated_at        = now()
 where is_seeded and name = 'KB stability series' and category = 'Stability'
   and primary_muscles = array['front_delts']::text[];

insert into public.exercises (tenant_id, name, category, primary_muscles, secondary_muscles, is_seeded)
select t.tenant_id, 'Bottoms up carry', 'Stability',
       array['front_delts']::text[], array['forearms','abs','traps']::text[], true
  from (select distinct tenant_id from public.exercises where is_seeded) t
    on conflict (tenant_id, name, category) do nothing;

-- Keep the seed source of truth in step with every correction above. 128 rows: the original
-- 127 plus the one movement the KB series was hiding that was not already filed elsewhere.
--
-- The signature grows a `video_url`, which is why this drops rather than replaces. Without it
-- the two demo links above would reach the tenants that had already seeded and NOBODY ELSE —
-- a fresh tenant would get a library subtly poorer than his, which is the exact "the two must
-- never disagree" failure this file opens by warning about.
drop function if exists public._exercise_seed_muscles();

create function public._exercise_seed_muscles()
returns table (category text, name text, primary_muscles text[], secondary_muscles text[], video_url text)
language sql
immutable
set search_path = ''
as $$
  values
      ('Upper Body', 'Barbell bench press', array['chest']::text[], array['triceps','front_delts']::text[], null::text),
      ('Upper Body', 'Incline DB bench', array['chest']::text[], array['front_delts','triceps']::text[], null::text),
      ('Upper Body', 'SA incline bench', array['chest']::text[], array['front_delts','triceps','obliques']::text[], null::text),
      ('Upper Body', 'Hex press', array['chest']::text[], array['triceps','front_delts']::text[], null::text),
      ('Upper Body', 'Chest fly', array['chest']::text[], array['front_delts']::text[], null::text),
      ('Upper Body', 'Cable delt fly', array['rear_delts']::text[], array['upper_back','side_delts']::text[], 'https://youtu.be/hWrcGjjd9VU'),
      ('Upper Body', 'High pull', array['traps','side_delts']::text[], array['upper_back','biceps']::text[], null::text),
      ('Upper Body', 'Hang clean', array['full_body']::text[], array['traps','quads','glutes','hamstrings']::text[], null::text),
      ('Upper Body', 'Machine row', array['upper_back','lats']::text[], array['biceps','rear_delts']::text[], null::text),
      ('Upper Body', 'SA DB row', array['lats']::text[], array['upper_back','biceps','rear_delts']::text[], null::text),
      ('Upper Body', 'SA cable row', array['lats']::text[], array['upper_back','biceps','rear_delts']::text[], null::text),
      ('Upper Body', 'Renegade row', array['lats']::text[], array['abs','upper_back','biceps','obliques']::text[], null::text),
      ('Upper Body', 'Inverted row', array['upper_back']::text[], array['lats','biceps','rear_delts']::text[], null::text),
      ('Upper Body', 'Skullcrusher', array['triceps']::text[], '{}'::text[], null::text),
      ('Upper Body', 'Rev skullcrusher', array['triceps']::text[], '{}'::text[], null::text),
      ('Upper Body', 'Tri kickback', array['triceps']::text[], '{}'::text[], null::text),
      ('Upper Body', 'Tri ext', array['triceps']::text[], '{}'::text[], null::text),
      ('Upper Body', 'Push up variations', array['chest']::text[], array['triceps','front_delts','abs']::text[], null::text),
      ('Upper Body', 'Pull up variations', array['lats']::text[], array['biceps','upper_back','forearms']::text[], null::text),
      ('Upper Body', 'Chin up variations', array['lats','biceps']::text[], array['upper_back']::text[], null::text),
      ('Upper Body', 'Lat pulldown', array['lats']::text[], array['biceps','upper_back']::text[], null::text),
      ('Upper Body', 'Preacher curls', array['biceps']::text[], array['forearms']::text[], null::text),
      ('Upper Body', 'Concentration curl', array['biceps']::text[], array['forearms']::text[], null::text),
      ('Upper Body', 'DB curl variation', array['biceps']::text[], array['forearms']::text[], null::text),
      ('Upper Body', 'Shrug variation', array['traps']::text[], array['forearms']::text[], null::text),
      ('Upper Body', 'Front/lat raise', array['front_delts','side_delts']::text[], array['traps']::text[], null::text),
      ('Upper Body', 'ITYA', array['upper_back','rear_delts']::text[], array['traps']::text[], null::text),
      ('Upper Body', 'Facepull + raise', array['rear_delts']::text[], array['upper_back','traps']::text[], null::text),
      ('Upper Body', 'Shoulder press variations', array['front_delts','side_delts']::text[], array['triceps','traps']::text[], null::text),
      ('Upper Body', 'Battle rope', array['full_body']::text[], array['front_delts','forearms','abs']::text[], null::text),
      ('Lower Body', 'Barbell squat', array['quads','glutes']::text[], array['hamstrings','lower_back','abs']::text[], null::text),
      ('Lower Body', 'Pendulum lunge', array['quads','glutes']::text[], array['hamstrings','adductors']::text[], null::text),
      ('Lower Body', 'Lateral lunge', array['adductors','quads']::text[], array['glutes','abductors']::text[], null::text),
      ('Lower Body', 'Walking lunge', array['quads','glutes']::text[], array['hamstrings','adductors']::text[], null::text),
      ('Lower Body', 'reverse lunge', array['quads','glutes']::text[], array['hamstrings']::text[], null::text),
      ('Lower Body', 'step up', array['quads','glutes']::text[], array['hamstrings','calves']::text[], null::text),
      ('Lower Body', 'Step up w/ knee drive', array['quads','glutes']::text[], array['hip_flexors','calves']::text[], null::text),
      ('Lower Body', 'Step up knee drive rev lunge', array['quads','glutes']::text[], array['hip_flexors','hamstrings']::text[], null::text),
      ('Lower Body', 'SB ham curl', array['hamstrings']::text[], array['glutes','abs']::text[], null::text),
      ('Lower Body', 'Nordic ham curl', array['hamstrings']::text[], array['glutes','calves']::text[], null::text),
      ('Lower Body', 'SL SB ham curl', array['hamstrings']::text[], array['glutes','abs']::text[], null::text),
      ('Lower Body', 'Ham curl machine (1,1,2)', array['hamstrings']::text[], array['calves']::text[], null::text),
      ('Lower Body', 'Leg ext', array['quads']::text[], '{}'::text[], null::text),
      ('Lower Body', 'Calf raise', array['calves']::text[], '{}'::text[], null::text),
      ('Lower Body', 'Squat jump', array['quads','glutes']::text[], array['calves','hamstrings']::text[], null::text),
      ('Lower Body', 'Wall sit', array['quads']::text[], array['glutes']::text[], null::text),
      ('Lower Body', 'Hip adductor/abductor', array['adductors','abductors']::text[], array['glutes']::text[], null::text),
      ('Lower Body', 'Goblet squat', array['quads','glutes']::text[], array['abs','adductors']::text[], null::text),
      ('Lower Body', 'Deadlift', array['hamstrings','glutes','lower_back']::text[], array['traps','quads','forearms','lats']::text[], null::text),
      ('Lower Body', 'RDL', array['hamstrings','glutes']::text[], array['lower_back','forearms']::text[], null::text),
      ('Lower Body', 'SL RDL', array['hamstrings','glutes']::text[], array['lower_back','abs']::text[], null::text),
      ('Lower Body', 'B stance RDL', array['hamstrings','glutes']::text[], array['lower_back']::text[], null::text),
      ('Lower Body', 'Straight leg RDL', array['hamstrings']::text[], array['glutes','lower_back']::text[], null::text),
      ('Lower Body', 'Hammy walkouts', array['hamstrings']::text[], array['glutes','abs']::text[], null::text),
      ('Lower Body', 'Glute bridge', array['glutes']::text[], array['hamstrings']::text[], null::text),
      ('Lower Body', 'Banded hip thrusts', array['glutes']::text[], array['hamstrings','abductors']::text[], null::text),
      ('Lower Body', 'Split squat', array['quads','glutes']::text[], array['hamstrings','adductors']::text[], null::text),
      ('Lower Body', 'Bulg split squat complex', array['quads','glutes']::text[], array['hamstrings','adductors']::text[], null::text),
      ('Lower Body', 'Sled', array['quads','glutes']::text[], array['calves','hamstrings']::text[], null::text),
      ('Lower Body', 'SL squat', array['quads','glutes']::text[], array['hamstrings','abs']::text[], null::text),
      ('Core', 'Decline medball OH toss', array['abs']::text[], array['obliques','front_delts']::text[], null::text),
      ('Core', 'Deadbug', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Deadbug iso', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Paloff rot variations', array['obliques']::text[], array['abs']::text[], null::text),
      ('Core', 'Rocky sit-ups', array['abs','obliques']::text[], array['hip_flexors']::text[], 'https://youtube.com/shorts/V5nsKpBvTpU'),
      ('Core', 'Plank variations', array['abs']::text[], array['obliques','front_delts','glutes']::text[], null::text),
      ('Core', 'Bracing', array['abs']::text[], array['obliques']::text[], null::text),
      ('Core', 'KB drag', array['abs']::text[], array['obliques','front_delts']::text[], null::text),
      ('Core', 'Toe touches', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Russian twists', array['obliques']::text[], array['abs']::text[], null::text),
      ('Core', 'SA farmers march', array['abs','obliques']::text[], array['forearms','traps']::text[], null::text),
      ('Core', 'Farmers carry', array['forearms','traps']::text[], array['abs','obliques']::text[], null::text),
      ('Core', 'KB around the world', array['obliques']::text[], array['abs','front_delts']::text[], null::text),
      ('Core', 'Bird dog variations', array['abs','lower_back']::text[], array['glutes']::text[], null::text),
      ('Core', '6 inches', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Flutter kicks', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Scissor kicks', array['abs']::text[], array['hip_flexors','adductors']::text[], null::text),
      ('Core', 'Windshield wipers', array['obliques']::text[], array['abs']::text[], null::text),
      ('Core', 'Leg raises', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Side bends', array['obliques']::text[], '{}'::text[], null::text),
      ('Core', 'Rollouts', array['abs']::text[], array['lats','front_delts']::text[], null::text),
      ('Core', 'Ball crunch', array['abs']::text[], '{}'::text[], null::text),
      ('Core', 'Rev crunch', array['abs']::text[], array['hip_flexors']::text[], null::text),
      ('Core', 'Woodchop', array['obliques']::text[], array['abs','front_delts']::text[], null::text),
      ('Core', 'Bicycle crunches', array['obliques']::text[], array['abs','hip_flexors']::text[], null::text),
      ('Core', 'Frog sit ups', array['abs']::text[], array['hip_flexors','adductors']::text[], null::text),
      ('Core', 'Rev hyper', array['lower_back','glutes','hamstrings']::text[], '{}'::text[], null::text),
      ('Core', 'Superman', array['lower_back']::text[], array['glutes','upper_back']::text[], null::text),
      ('Core', 'Plank shoulder tap', array['abs']::text[], array['obliques','front_delts']::text[], null::text),
      ('Core', 'Copenhagen', array['adductors']::text[], array['obliques','abs']::text[], null::text),
      ('Cardio', 'Bike', array['quads']::text[], array['glutes','calves','hamstrings']::text[], null::text),
      ('Cardio', 'Stairmaster', array['quads','glutes']::text[], array['calves','hamstrings']::text[], null::text),
      ('Cardio', 'Treadmill', array['quads','hamstrings']::text[], array['calves','glutes']::text[], null::text),
      ('Cardio', 'Sprints', array['hamstrings','quads']::text[], array['glutes','calves']::text[], null::text),
      ('Cardio', 'Tempo runs', array['quads','hamstrings']::text[], array['calves','glutes']::text[], null::text),
      ('Cardio', 'Redlight greenlight', array['quads']::text[], array['glutes','calves']::text[], null::text),
      ('Cardio', 'Sled push', array['quads','glutes']::text[], array['calves','hamstrings']::text[], null::text),
      ('Cardio', 'Jump rope', array['calves']::text[], array['quads','forearms']::text[], null::text),
      ('Cardio', 'Burpee', array['full_body']::text[], array['chest','quads','abs']::text[], null::text),
      ('Mobility', 'World''s greatest', array['hip_flexors']::text[], array['adductors','hamstrings','upper_back']::text[], null::text),
      ('Mobility', 'Wall slides', array['upper_back']::text[], array['rear_delts','traps']::text[], null::text),
      ('Mobility', 'Adductor rockbacks', array['adductors']::text[], array['hip_flexors']::text[], null::text),
      ('Mobility', 'Cossack squats', array['adductors']::text[], array['quads','glutes','abductors']::text[], null::text),
      ('Mobility', '90/90', array['hip_flexors']::text[], array['glutes','adductors']::text[], null::text),
      ('Mobility', 'Lumbar rotations', array['lower_back']::text[], array['obliques']::text[], null::text),
      ('Mobility', 'Knee drops', array['obliques','lower_back']::text[], array['hip_flexors']::text[], null::text),
      ('Mobility', 'Ankle rotations', array['calves']::text[], '{}'::text[], null::text),
      ('Mobility', 'Squat mobility', array['hip_flexors']::text[], array['adductors','quads','calves']::text[], null::text),
      ('Mobility', 'Cat cow', array['lower_back']::text[], array['abs','upper_back']::text[], null::text),
      ('Mobility', 'Downward dog to cobra', array['hamstrings']::text[], array['lats','lower_back','calves']::text[], null::text),
      ('Mobility', 'Pigeon', array['glutes']::text[], array['hip_flexors']::text[], null::text),
      ('Mobility', 'Figure 4', array['glutes']::text[], array['hip_flexors']::text[], null::text),
      ('Mobility', 'Thread the needle', array['upper_back']::text[], array['rear_delts','lats']::text[], null::text),
      ('Mobility', 'KB windmills', array['obliques']::text[], array['hamstrings','front_delts','adductors']::text[], null::text),
      ('Mobility', 'Leg raise over KB', array['hip_flexors']::text[], array['abs','adductors']::text[], null::text),
      ('Mobility', 'Lat leg swings', array['adductors']::text[], array['abductors','hip_flexors']::text[], null::text),
      ('Stability', 'Split stance iso', array['quads','glutes']::text[], array['abs']::text[], null::text),
      ('Stability', 'Calf raise iso', array['calves']::text[], '{}'::text[], null::text),
      ('Stability', 'Renegade row', array['lats']::text[], array['abs','upper_back','biceps','obliques']::text[], null::text),
      ('Stability', 'SL stand with manipulation', array['calves','abductors']::text[], array['glutes','abs']::text[], null::text),
      ('Stability', 'High plank position', array['abs']::text[], array['front_delts','glutes']::text[], null::text),
      ('Stability', 'Heel to toe walking', array['calves']::text[], array['abs']::text[], null::text),
      ('Stability', 'KB stability series', array['full_body']::text[], array['abs','forearms']::text[], null::text),
      ('Stability', 'SB push up', array['chest']::text[], array['abs','triceps','front_delts']::text[], null::text),
      ('Stability', 'SB squat', array['quads']::text[], array['glutes','abs']::text[], null::text),
      ('Stability', 'SB plank', array['abs']::text[], array['obliques','front_delts']::text[], null::text),
      ('Stability', 'Any iso', array['full_body']::text[], '{}'::text[], null::text),
      ('Stability', 'Bottoms up carry', array['front_delts']::text[], array['forearms','abs','traps']::text[], null::text)
$$;

revoke execute on function public._exercise_seed_muscles() from public, anon, authenticated;

-- The seeder has to carry the new column through, or the links sit in the source of truth and
-- never reach a tenant.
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
    select _tenant, s.name, s.category, s.primary_muscles, s.secondary_muscles, s.video_url, true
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
