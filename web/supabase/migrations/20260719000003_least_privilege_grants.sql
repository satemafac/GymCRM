-- Least-privilege table grants, and a fix for the thing that keeps undoing them.
--
-- ROOT CAUSE: the project carries `ALTER DEFAULT PRIVILEGES ... GRANT ALL ON TABLES TO
-- anon/authenticated`. Every new table is therefore born with ALL granted to both roles,
-- and per-table GRANTs in later migrations are additive — they never take it back. The
-- previous migration revoked today's tables, but the next `create table` would have
-- silently reintroduced it. Fix the default first, then restate each table's privileges.
--
-- WHY IT MATTERS even though RLS is enabled: TRUNCATE is not row-level. A role holding
-- TRUNCATE can empty a table regardless of policy, so `credit_ledger` and `bookings`
-- carrying TRUNCATE for `authenticated` is a real hole rather than a redundant grant.
-- SELECT/INSERT/UPDATE/DELETE are RLS-gated; TRUNCATE, REFERENCES and TRIGGER are not.

-- 1. Stop new tables from being born permissive. service_role keeps its defaults; it is
--    the server-side identity (Stripe webhook, server actions) and bypasses RLS by design.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on tables from authenticated;

-- 2. Reset every domain table, then grant back exactly what the app uses.
revoke all on
  public.tenants, public.profiles, public.tenant_members, public.invitations,
  public.locations, public.availability_rules, public.availability_blocks,
  public.packages, public.bookings, public.orders, public.subscriptions,
  public.credit_balances, public.credit_ledger, public.notifications
  from anon, authenticated;

-- Reads are RLS-gated everywhere.
grant select on
  public.tenants, public.profiles, public.tenant_members, public.invitations,
  public.locations, public.availability_rules, public.availability_blocks,
  public.packages, public.bookings, public.orders, public.subscriptions,
  public.credit_balances, public.credit_ledger, public.notifications
  to authenticated;

-- Writes the app actually performs with the caller's own client:
--   profiles          — a guardian inserts a dependent (profiles_insert_dependent);
--                       self/coach edits (profiles_update_self, profiles_update_by_coach)
--   tenant_members    — trainer assigns a client's location
--   invitations       — trainer invites a client
--   locations / availability_rules / availability_blocks / packages — trainer setup,
--                       plus the decline-and-block path in booking.ts
grant insert, update on public.profiles to authenticated;
grant update on public.tenant_members to authenticated;
grant insert on public.invitations to authenticated;
grant insert, update, delete on
  public.locations, public.availability_rules, public.availability_blocks, public.packages
  to authenticated;

-- Everything else (bookings, orders, subscriptions, credit_balances, credit_ledger,
-- notifications) stays SELECT-only: those are written by SECURITY DEFINER RPCs, which run
-- as the function owner, or by the service-role client.

-- 3. service_role is the server identity and must retain full access.
grant all on
  public.tenants, public.profiles, public.tenant_members, public.invitations,
  public.locations, public.availability_rules, public.availability_blocks,
  public.packages, public.bookings, public.orders, public.subscriptions,
  public.credit_balances, public.credit_ledger, public.notifications
  to service_role;
