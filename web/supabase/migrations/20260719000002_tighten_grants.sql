-- Defense in depth: make table privileges agree with the policies.
--
-- Hosted Supabase applies default privileges that GRANT ALL on new public tables to
-- anon/authenticated/service_role. Our per-table GRANTs were additive, so they never took
-- that away — a dump of production showed `GRANT ALL ... TO "anon"` on the money tables,
-- profiles and notifications.
--
-- Nothing is currently exposed: RLS is enabled everywhere and all 31 policies are scoped
-- `to authenticated`, so anon matches no policy and is already denied. That is precisely
-- why this is safe to revoke — anon cannot be relying on a privilege RLS never honours.
-- But it means a single mistakenly permissive policy would hand anon whole tables, so
-- remove the standing privilege rather than depending on RLS alone.

revoke all on
  public.tenants, public.profiles, public.tenant_members, public.invitations,
  public.locations, public.availability_rules, public.availability_blocks,
  public.packages, public.bookings, public.orders, public.subscriptions,
  public.credit_balances, public.credit_ledger, public.notifications
  from anon;

-- These tables are written only by SECURITY DEFINER RPCs or the service-role client
-- (the Stripe webhook and server actions); their policies already permit no client
-- writes. Drop the write privilege so the grant states the same rule.
--
-- Deliberately NOT included: locations / availability_rules / availability_blocks /
-- packages, which trainers write directly through the app, and the foundation tables
-- (profiles, tenant_members, invitations) which the signup and invite flows write.
revoke insert, update, delete on
  public.bookings, public.orders, public.subscriptions,
  public.credit_balances, public.credit_ledger, public.notifications
  from authenticated;
