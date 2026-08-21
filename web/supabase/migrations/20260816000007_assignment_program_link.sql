-- Which programme an assignment came from.
--
-- Without this a buyer's workouts are indistinguishable from anything else their trainer
-- assigned, so a purchased programme cannot show its OWN workouts — only "go look in the
-- Workouts tab and figure out which ones are yours".
--
-- Nullable and `on delete set null` on purpose: the overwhelming majority of assignments come
-- from ordinary coaching and have no programme, and retiring a programme must not delete the
-- workouts people already bought — it only forgets where they came from.
alter table public.workout_assignments
  add column if not exists program_id uuid references public.programs (id) on delete set null;

-- The card's query: this client's workouts from this programme.
create index if not exists workout_assignments_program_idx
  on public.workout_assignments (client_id, program_id)
  where program_id is not null;

comment on column public.workout_assignments.program_id is
  'Set when the assignment was created by a program purchase. Null for ordinary coaching.';
