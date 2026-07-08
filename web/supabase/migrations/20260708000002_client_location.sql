-- Assign a client to a home location for scheduling. Nullable: a client with an
-- assigned location only sees that location's bookable slots; unassigned clients
-- see all locations (backwards-compatible). Trainers set this on the membership.
-- RLS is unchanged: members read their own membership (so the client can see their
-- location), and only staff can update it (members_manage policy).
alter table public.tenant_members
  add column location_id uuid references public.locations (id) on delete set null;

create index tenant_members_location_idx on public.tenant_members (location_id);
