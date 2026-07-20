-- Client onboarding marker (PRD §3.8).
--
-- The intake FIELDS already exist on profiles from Phase 0 (gender, birth_date, height_cm,
-- weight_kg, goals, limitations, training_frequency, client_type). What was missing is a
-- way to know whether a client has been THROUGH onboarding — so a new client is guided into
-- it once, and everyone else is left alone.
--
-- A dedicated column, not inference from null fields: a client who legitimately leaves
-- "injury history" blank has still onboarded, and inferring from nulls would nag them
-- forever. onboarded_at records the fact directly.

alter table public.profiles
  add column if not exists onboarded_at timestamptz;

-- Backfill everyone who already exists to their creation time. These are current users;
-- retroactively forcing them through a new form on their next login would be an ambush, and
-- the trainer already has the intake for the clients onboarded before this shipped. Only
-- accounts created AFTER this migration get a null marker and therefore the flow.
update public.profiles
set onboarded_at = created_at
where onboarded_at is null;
