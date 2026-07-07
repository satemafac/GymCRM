# Data Model — Postgres (Supabase)

**v2.1 — 2026-07-07.** Rewritten for the Vercel/Supabase/Next.js re-platform (Phase 0). This supersedes the previous Firestore schema. Authoritative DDL lives in [web/supabase/migrations/](../web/supabase/migrations/); the typed query mirror is [web/src/db/schema.ts](../web/src/db/schema.ts). See [roadmap.md](roadmap.md) and [build-phases.md](build-phases.md) for phase scope.

## Principles

- **Postgres, relational, RLS-secured.** Row-Level Security is the analog of the old Firestore rules: every table enables RLS, and access is granted through tenant membership + role.
- **Multi-tenant from day one.** Domain tables carry a `tenant_id`; a user may belong to several tenants (role lives on the membership, not the profile).
- **Supabase Auth owns identity.** `auth.users` is the identity table; `public.profiles` is 1:1 with it via a signup trigger.
- **Canonical units are metric** (`height_cm`, `weight_kg`); the UI converts to imperial for display.

## Phase 0 tables (the foundation)

| Table | Purpose | Key columns |
|---|---|---|
| `profiles` | 1:1 with `auth.users`; identity + onboarding baseline (PRD §3.8) | `id` (FK auth.users), `full_name`, `phone`, `gender`, `birth_date`, `height_cm`, `weight_kg`, `goals`, `limitations`, `training_frequency`, `client_type` |
| `tenants` | One per trainer business | `id`, `name`, `slug` (subdomain/booking key), `branding` jsonb, `locations` jsonb, `policies` jsonb |
| `tenant_members` | user↔tenant link carrying the role | `tenant_id`, `user_id`, `role` (owner/trainer/client/admin), `status`; unique `(tenant_id, user_id)` |
| `invitations` | trainer invites a client/trainer into a tenant | `tenant_id`, `email`, `role`, `token` (uuid), `status`, `expires_at`, `accepted_at` |

**Enums:** `app_role` (owner, trainer, client, admin), `client_type` (in_person, virtual, hybrid), `member_status` (active, invited, inactive), `invitation_status` (pending, accepted, expired, revoked).

## Security model (RLS)

Helper functions (SECURITY DEFINER, so policies don't recurse):
- `is_tenant_member(tenant)` — is the caller an active member?
- `has_tenant_role(tenant, roles[])` — active member with one of these roles?
- `shares_tenant_with(user)` — do caller and `user` share a tenant? (drives trainer↔client visibility)

Policy summary: profiles are visible to yourself and anyone sharing a tenant; editable by self, and by coaches for their clients. Tenants/members/invitations are readable by members and managed by owners/trainers/admins of that tenant.

## Transactional RPCs

Chicken-and-egg writes go through SECURITY DEFINER functions rather than raw inserts:
- `create_tenant(name, slug, branding)` — creates the tenant and the caller's owner membership atomically (trainer signup).
- `accept_invitation(token)` — validates a pending, unexpired invite, joins the tenant, marks it accepted (client onboarding).
- `invitation_details(token)` — safe, public-readable invite fields for the acceptance page (invitee isn't a member yet).
- `expire_invitations()` — idempotent expiry sweep, called by the Vercel Cron route.

## Later phases (not yet modeled)

Phase 1 adds `locations`/`availability`, `packages`, `credit_ledger`, `bookings`/`booking_requests`, `subscriptions`. Phase 2 adds `exercises`, `programs`, `workouts`, `workout_logs`, `check_in_forms`, `check_ins`, progress metrics. Phase 3 adds `products` (program sales) and client `tags`/groups. Each new table applies the same `tenant_id` + RLS pattern established here.

## Storage

Progress photos and assets go to **Supabase Storage** buckets (per-tenant paths), with storage RLS mirroring the table policies. Modeled in Phase 2 when check-ins land.
