-- Set types: tell a warm-up apart from a working set.
--
-- Until now every logged set counted equally, which quietly inflated every number built on
-- top of them — session volume, total reps, personal records and the training-balance view
-- all treated a light warm-up as a hard set. The balance card had to carry a disclaimer
-- ("warm-ups included") because the data could not tell the difference.
--
-- `working` is the default so every set already in the table keeps its current meaning, and
-- a client who never touches the control logs exactly what they logged before.
--
--   working  — a real set, the thing progress is measured on
--   warmup   — ramp-up work; logged for the record, excluded from stats
--   drop     — a drop set taken past the working set, usually to failure
--   failure  — a working set taken to failure, worth marking for the coach

create type public.set_type as enum ('working', 'warmup', 'drop', 'failure');

alter table public.logged_sets
  add column if not exists set_type public.set_type not null default 'working';

-- The stats queries all filter on (tenant, exercise, completed) and now on set_type; keeping
-- it in the existing access path avoids a second index.
create index if not exists logged_sets_stats_idx
  on public.logged_sets (tenant_id, exercise_id, set_type, performed_at desc);

comment on column public.logged_sets.set_type is
  'working sets drive every metric; warmup/drop/failure are recorded but excluded from volume, PR and balance maths.';

-- RPE (public.logged_sets.rpe) has existed since the Phase 2 core migration but nothing ever
-- wrote to it — same class of gap as rest_seconds. It is now captured in the logger; no
-- schema change needed here, only the note that it is live.
comment on column public.logged_sets.rpe is
  'Rate of perceived exertion, 6-10 in half steps. Client-entered, optional.';
