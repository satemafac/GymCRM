# Data Model — Postgres (Supabase)

**v2.4 — 2026-08-16.** Rewritten for the Vercel/Supabase/Next.js re-platform (Phase 0), extended through Phase 2 (coaching core), the post-demo additions of 2026-08-10/11 (exercise anatomy), and Phase 3 (growth) on 2026-08-15/16. This supersedes the previous Firestore schema. Authoritative DDL lives in [web/supabase/migrations/](../web/supabase/migrations/); the typed query mirror is [web/src/db/schema.ts](../web/src/db/schema.ts). See [roadmap.md](roadmap.md) and [build-phases.md](build-phases.md) for phase scope.

## Principles

- **Postgres, relational, RLS-secured.** Row-Level Security is the analog of the old Firestore rules: every table enables RLS, and access is granted through tenant membership + role.
- **Multi-tenant from day one.** Domain tables carry a `tenant_id`; a user may belong to several tenants (role lives on the membership, not the profile).
- **Supabase Auth owns identity.** `auth.users` is the identity table; `public.profiles` is 1:1 with it via a signup trigger.
- **Canonical units are metric** (`height_cm`, `weight_kg`); the UI converts to imperial for display.

## Phase 0 tables (the foundation)

| Table | Purpose | Key columns |
|---|---|---|
| `profiles` | 1:1 with `auth.users`; identity + onboarding baseline (PRD §3.8) | `id` (FK auth.users), `managed_by` (guardian, for family sub-accounts — null for a normal login), `full_name`, `phone` (E.164), `avatar_url` (storage object path, not a URL), `gender`, `birth_date`, `height_cm`, `weight_kg`, `goals`, `limitations`, `training_frequency`, `client_type`, `onboarded_at` (null gates the client into the intake flow) |
| `tenants` | One per trainer business | `id`, `name`, `slug` (subdomain/booking key), `bio` ("about your coach" blurb), `branding` jsonb, `locations` jsonb, `policies` jsonb |
| `tenant_members` | user↔tenant link carrying the role | `tenant_id`, `user_id`, `role` (owner/trainer/client/admin), `status`; unique `(tenant_id, user_id)` |
| `invitations` | trainer invites a client/trainer into a tenant | `tenant_id`, `email`, `role`, `token` (uuid), `status`, `expires_at`, `accepted_at` |

**Enums:** `app_role` (owner, trainer, client, admin), `client_type` (in_person, virtual, hybrid), `member_status` (active, invited, inactive), `invitation_status` (pending, accepted, expired, revoked).

**Client type gates programming** (migration `20260822000003`). `profiles.client_type` stopped being an intake answer on 2026-08-22 and became an access control: a `profiles_guard_client_type` trigger rejects any change by a caller who isn't staff sharing a tenant with the target (a null `auth.uid()` — service role, or our own SECURITY DEFINER functions — passes, which is how the Stripe webhook promotes a buyer). `has_programming_access(_client)` is the rule, and **null means access** so existing clients and storefront buyers are not locked out. `workout_assignments_select` applies it, with `program_id is not null` as an always-allowed exception; `workout_templates_select` and `workout_template_items_select` narrowed from `is_tenant_member` — which had exposed the trainer's entire library to every client — to staff-or-assigned. `packages.grants_programming` promotes `in_person → hybrid` on payment, never demotes. The UI labels `virtual` as **"Online"**; the enum is unchanged.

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

## Phase 1 tables (scheduling + credits) — **added 2026-07-08**

Migration `20260708000001_phase1_scheduling_credits.sql`. Same `tenant_id` + RLS pattern; money tables are **read-only under RLS** and mutated exclusively through SECURITY DEFINER RPCs.

| Table | Purpose | Notes |
|---|---|---|
| `locations` | training locations | `slug`, `timezone` (IANA); availability + bookings reference them |
| `availability_rules` | weekly recurring availability | `weekday`, `start_time`/`end_time`, `slot_minutes`; `location_id`/`trainer_id` null = tenant-wide |
| `availability_blocks` | one-off time off | carves out of the rules |
| `client_maxes` | a client's max per lift, entered by the trainer | `max_kg`, `tested_on`; one per (tenant, client, exercise); staff write, the client reads; `estimated_maxes` prefers it over the logged estimate (20261206000001) |
| `packages` | sellable products | `kind` (package/subscription), `session_count`, `price_cents`, `stripe_*`, `shown_to` (client types that see it in the shop; null = by its sessions, 20261205000001) |
| `orders` | one-off Stripe purchases | fulfilled → `grant_credits`; idempotent via `pending`→`paid` flip |
| `subscriptions` | recurring plans mirrored from Stripe | `sessions_per_cycle`, `stripe_subscription_id` unique |
| `bookings` | appointments | state machine: requested→confirmed→completed / cancelled / declined / no_show |
| `credit_balances` | authoritative per-client counter | one row per (tenant, client); locked `FOR UPDATE` on every change |
| `credit_ledger` | **append-only** audit trail | every balance change; `balance_after` snapshot; forfeits logged as 0-amount markers |

**Enums:** `booking_status`, `credit_txn_type`, `product_kind`, `subscription_status`, `payment_status`.

**Credit engine RPCs (SECURITY DEFINER):** `_apply_credit` (internal, atomic lock+ledger), `grant_credits`, `adjust_credits`, `request_booking` (holds a credit), `approve_/decline_/cancel_/mark_no_show/complete_booking`. Deduct on request; restore on decline/timely-cancel/staff-cancel; forfeit on late-cancel/no-show.

**Credit expiry** (migration `20260822000002`, from the 2026-08-22 voice memo). `credit_balances.expires_at` is **one deadline per client**, not per batch: the PRD originally specified expiring batches with deduct-soonest-first, but `balance` is a scalar so there was never any batch identity to sort — and one deadline is how the trainer states the rule. `_refresh_credit_deadline` (internal) applies it after every grant: an `active`/`past_due`/`paused` subscription clears it, otherwise a grant's deadline extends it and never shortens it. `set_credit_deadline` hard-sets (the Stripe webhook on cancellation → a fresh 90 days; the trainer, to extend or waive for one client). `expire_credits()` is the nightly `/api/cron/expire-credits` sweep — it forfeits through `_apply_credit` so every expiry is an audited `expire` ledger row, and it is revoked from `authenticated` entirely. Validity comes from `packages.credit_validity_days`, then `tenants.policies.credit_validity_days`, then 90; `set_tenant_policies` is the only writer of that blob.

| `waiver_acceptances` | one row per client per waiver version | `20260822000001`. **Append-only and server-authored** — no insert/update/delete policies at all, and `accept_waiver(_tenant)` is the only door, taking the version from the tenant and the timestamp from the database clock. The text lives on `tenants.waiver_text`, with `waiver_version` derived by a trigger so an edit always re-prompts and cannot be made not to. Deliberately not backfilled: recording a signature nobody gave is the one thing a waiver must not do |

## Phase 2 tables (coaching core) — **added 2026-07-19**

Migrations `20260719000001` (notifications), `…000004` (exercise library + workout builder/logging), `…000005` (check-ins), plus the `20260720…` set (status-transition guards, child-`tenant_id` derivation, reminders, message moderation, onboarding, clear-notifications, avatars + business bio). Same `tenant_id` + RLS pattern. Two recurring hardening rules apply across all child tables here:

- **Child rows never trust a client-sent `tenant_id`.** BEFORE INSERT/UPDATE triggers derive `tenant_id` from the parent row (`check_in_answers`/`check_in_messages` from their check-in, `logged_sets` from their assignment) so a client can't forge cross-tenant rows even with a crafted request.
- **Money-like and system tables are SELECT-only under RLS;** writes go through SECURITY DEFINER RPCs scoped by `current_profile_id()` / `manages_client()` / `has_tenant_role()`.

### Exercise library + workouts

| Table | Purpose | Notes |
|---|---|---|
| `exercises` | the trainer's exercise catalog (seeded from the curated 127-exercise library) | `name`, `category` (the 6 seed categories), `video_url` (free-form demo link, any host), `notes`, `primary_muscles[]` / `secondary_muscles[]` (see **Exercise anatomy** below), `is_seeded` (curated 127 vs trainer-added, so a library refresh can replace seeds without touching custom work), `is_active`; unique `(tenant_id, name, category)` |
| `workout_templates` | reusable workout definitions | authored by staff; `name`, `notes`, `created_by` |
| `workout_template_items` | ordered exercises within a template | `position`, `group_label` (the A1/A2 superset pairing), prescribed `sets` (int) + `reps`/`weight` (**text** on purpose — "8-10", "AMRAP", "bodyweight"), `rest_seconds`, `notes` |
| `workout_assignments` | a template assigned to a client on a date | `title`, `scheduled_on`, state assigned → in_progress → completed (`workout_status`), `client_note`/`trainer_note`; the unit a client logs against |
| `logged_sets` | **client's actual performance** per set | `set_number`, `reps`, `weight_kg`, `rpe` (6–10, client-entered), `set_type` (`working`/`warmup`/`drop`/`failure`, default `working`), `completed`, `performed_at`; written offline-first and reconciled — idempotent on unique `(assignment_id, client_set_id)` (a client-generated set id) so a replayed offline queue can't double-insert |

**Exercise anatomy** (migration `20260810000001`, from the 2026-08-10 demo feedback — the trainer wanted Hevy's "muscle diagram, not a YouTube video"). `exercises.primary_muscles[]` / `secondary_muscles[]` hold keys from a fixed 20-muscle vocabulary plus `full_body`, mirrored in [`web/src/lib/muscles.ts`](../web/src/lib/muscles.ts); a `exercises_muscles_known` **check constraint** rejects anything outside it, so the DB and the TypeScript vocabulary cannot silently drift. All 127 seeded exercises are mapped. One reusable SVG body map is drawn from this data rather than licensing per-exercise artwork, so exercises the trainer adds later are covered for free. `public._exercise_seed_muscles()` is the single source of truth for both the backfill and `seed_exercise_library()`.

**Only working sets count.** Every metric below filters `set_type = 'working'` (migration `20260814000001`), so a warm-up is kept in the log but never inflates volume, total reps, PR detection or muscle balance. Before this, the balance card had to carry a "warm-ups included" disclaimer because the data could not tell them apart.

**Derived, not stored.** The training-balance view (sets per muscle group), the consistency heatmap/streak, session duration, and every per-exercise metric (heaviest weight, one-rep max, best-set and session volume, total reps, PR detection) add **no tables and no columns** — they are computed in [`lib/training-load.ts`](../web/src/lib/training-load.ts) and [`lib/exercise-stats.ts`](../web/src/lib/exercise-stats.ts) from `logged_sets` joined to `exercises`. If you are looking for a `muscle_volume` table, there isn't one on purpose.

### Check-ins

| Table | Purpose | Notes |
|---|---|---|
| `check_in_forms` | a questionnaire template | staff-authored; `name`, `description`, `is_active`, `created_by` |
| `check_in_questions` | ordered questions on a form | `prompt`, `type` (`check_in_question_type`: scale/text/number/photo/boolean), `position`, `required`, `config` jsonb |
| `check_in_schedules` | cadence binding a form to a client | `weekdays smallint[]` (which days are due — not a fixed weekly/monthly enum), `starts_on`/`ends_on`, `is_active`; unique `(form_id, client_id)`; drives materialization |
| `check_ins` | **one row per due date** — compliance only means something if an un-submitted check-in still exists | status: pending → submitted → reviewed, plus terminal `missed`; `due_on`, `submitted_at`, `reviewed_at`, `reminded_at` (reminder-cron idempotency key) |
| `check_in_answers` | a client's answer to one question | scale/number/text/boolean value + optional photo path |
| `check_in_messages` | the per-check-in comment thread | client ↔ coach; tenant_id derived from the parent check-in |

**Client-write guardrails:** a `check_ins_guard_client_update` trigger whitelists the transitions a client may make (they can submit, not review; `missed` is terminal and can't be laundered back to `pending`→`submitted` by the reminder sweep). `materialize_check_ins` (SECURITY DEFINER) requires a staff caller and clamps how far ahead it will create rows.

### Notifications

| Table | Purpose | Notes |
|---|---|---|
| `notifications` | in-app activity feed (booking requests, submitted check-ins, replies…) | `recipient_id`, `kind`, `link`, `read_at`; SELECT-only under RLS. Writes are server-authored via the `lib/notifications.ts` chokepoint; reads/dismissals via `mark_notifications_read` / `clear_notifications`, scoped so a guardian also sees a dependent's feed |
| `form_videos` | a client's form-check clip on one exercise, and the trainer's critique | `20260822000004`. Private `form-videos` bucket (100 MB, mp4/quicktime/webm), keyed `<tenant>/<client>/<assignment>/<uuid>` with **both** leading segments checked, like check-in photos. The app's only **browser-direct** upload: server actions cap at 3 MB, so the server mints a `createSignedUploadUrl` and the browser PUTs the bytes. Rows start `pending` and are invisible until the browser confirms, so an abandoned upload is not a broken video in the queue. A `form_videos_guard_review` trigger stops a client writing `trainer_note` / `reviewed_*` — RLS can restrict rows, not columns. Deleting is the client's alone, in both the table and the storage policy |
| `push_subscriptions` | web-push devices (one row per browser) | `20260720000008`. **User-owned**, unlike `notifications`: the client creates/deletes its own row (RLS `profile_id = current_profile_id()`), and every in-app notification fans out to the recipient's devices from the same chokepoint. Sends run server-side with the service role and self-prune on a 404/410. Needs a VAPID keypair (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`); absent keys = no push, no error |

**Check-in RPCs (SECURITY DEFINER):** `materialize_check_ins` (staff-only, cadence → due rows), `claim_due_check_in_reminders` (single `UPDATE … RETURNING` so a re-fired cron can't double-send), plus the notification helpers above.

## Phase 3 tables (growth) — **added 2026-08-15/16**

Segmentation, bulk email, and selling a programme to a stranger.

| Table | Purpose | Notes |
|---|---|---|
| `tags` | Free-form client labels ("Frederick", "lapsed") | Unique per tenant **case-insensitively** (`lower(name)`) — two casings would silently split a mailing list in half |
| `client_tags` | Which clients carry which tag | **Staff-only, with no client-facing policy at all.** Tags are internal CRM notes; "price-sensitive" is exactly what a trainer records and a client must never read |
| `email_recipients` | One row per (tenant, person), carrying the unsubscribe token | **No write policy for anyone.** An opt-out a trainer can undo is not an opt-out |
| `email_campaigns` | What was sent, to which segment, and what actually happened | Sent/failed/skipped counts written *after* the send; keeps `segment_name` so history survives the tag being deleted |
| `programs` | A sellable one-off programme | **The only anon-readable table in the schema**, and only where `is_published`. Draft by default |
| `program_purchases` | A sale, and who it provisioned | `stripe_session_id` is unique — the idempotency key that stops a Stripe retry creating a second account |
| `program_templates` | Which workouts a programme hands over | Staff-and-server only; clients read the assignments it produces, not this |

Plus one column: **`workout_assignments.program_id`** (nullable, `on delete set null`) records that an assignment came from a purchase, so a buyer's programme card can show its own workouts. Retiring a programme forgets the link rather than deleting workouts people paid for.

### The public surface, and how it is kept narrow

`/p/<tenant>/<program>` must work for someone with no session, which made `programs` the first
table `anon` can read. Two things keep that honest:

- **`programs_public_select` is gated on `is_published`**, so a draft is invisible — and an
  unpublished programme, a wrong slug and an unknown tenant all render the same 404, so the URL
  space cannot be probed for drafts.
- **`public_program(_tenant_slug, _program_slug)`** is a SECURITY DEFINER function returning
  exactly the eight fields the storefront renders. It exists because the page must also resolve
  the tenant slug, and `tenants_select` is `to authenticated` — widening *that* would have
  exposed `branding` and `policies` to the world, since RLS is row-level, not column-level.
  Being SECURITY DEFINER, the `is_published` clause inside it is the entire gate.

### Buying is a permanent claim on reading

`programs_purchased_select` deliberately is **not** gated on `is_published`. Without it, the day
a trainer retires a product, everyone who paid for it loses access to the thing they bought.
`program_purchases_own_select` is the matching policy for the receipt, extended to a guardian
via `manages_client` like every other client-facing rule here.

## Later phases (not yet modeled)

Phase 3 (growth) adds client `tags`/groups, mass email, and program sales (`products`). Each new table applies the same `tenant_id` + RLS pattern established here.

## Storage

Supabase Storage, private buckets, per-tenant paths, storage RLS mirroring the table policies (signed URLs for reads — nothing is public):

- **`check-in-photos`** — progress photos attached to check-in answers. Path `<tenant>/<client>/…`.
- **`avatars`** — profile pictures (2 MB cap, image mimes). Path `<tenant>/<profile>/avatar`; policies key on `storage.foldername()[1]` = tenant and `[2]` = profile, so a member writes only their own avatar (a guardian, their dependent's) and staff can read any member's. Uploads are client-downscaled to a ~512px thumbnail before hitting the bucket.
