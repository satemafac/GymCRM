# Build Phases — Hybrid Trainer Platform

**2026-07-03** · Tactical engineering companion to [roadmap.md](roadmap.md) (the strategic layer) and [PRD.md](PRD.md) (scope authority). Same phase numbering across all three. Timeline assumes part-time build cadence (~$300/mo engagement), MVP target 2–3 months, production rollout during the client's slow season (mid-August 2026 onward). Client sync every ~2 weeks.

## Where the codebase stands today

**2026-07-07 re-platform:** the app is being rebuilt in `web/` on Next.js + Supabase + Vercel (decision recorded in [roadmap.md §7](roadmap.md)). The legacy Firebase prototype (`frontend/`, `backend/`, `functions/`, Firebase config) is superseded and pending removal once the new stack is runtime-verified. Reusable ideas ported: auth + invite flow, Twilio/SendGrid→Resend messaging, phone validation, Tailwind design system, product docs.
Dropped: Firebase/Firestore/Cloud Functions, Coinbase/crypto payments, PDF invoicing as the payment centerpiece (Stripe-first now), address/emergency-contact onboarding fields, the stubbed Express routes.

---

## Phase 0 — Foundation & re-platform (~2 weeks) — **built 2026-07-07**

Re-platform to Vercel/Supabase/Next.js and do the multi-tenant surgery once, before wiring any feature. Delivered in `web/`:

- Next.js (App Router, TS) scaffold; Tailwind v4 dark-brand theme; pnpm.
- Supabase Postgres schema (`tenants`, `profiles` with onboarding fields, `tenant_members`, `invitations`) + enums, `tenant_id` scoping, **RLS policies**, and transactional RPCs (`create_tenant`, `accept_invitation`, `invitation_details`, `expire_invitations`); Drizzle typed mirror; seed script.
- Supabase Auth (SSR clients, `proxy.ts` route guard, login/signup/reset); invite flow (Resend email + Vercel Cron expiry).
- PWA: Serwist manifest + service worker + generated icons + install prompt; IndexedDB offline write-queue foundation.
- Stripe test-mode client + verified webhook route.
- Docs realigned (`data-model.md` → Postgres; CLAUDE.md dev commands).

**Exit criteria:** trainer signup + client invite/accept work under RLS tenant isolation; PWA installs; Stripe test event verifies; Vercel preview deploys. *(Static checks pass: typecheck, lint, production build. Runtime DB verification pending Docker/hosted Supabase.)*

## Phase 1 — Scheduling + credits engine (~3–4 weeks) → *the Acuity/Square replacement* — **built 2026-07-08 (local, verified)**

Recommended first feature phase: it fixes the live pain (Acuity's dead client app) for the in-person clients he has **today**, and builds the Stripe plumbing every later phase reuses. (Swappable with Phase 2 if the client prefers coaching first — confirm at next sync, PRD open question #9. Note: market-research §6's "lead with check-ins" is positioning advice — what to market — not a build-order constraint.)

**Build status (2026-07-08):** delivered in `web/` and verified against local Postgres, not yet on production. Migration `20260708000001` adds `locations`, `availability_rules`, `availability_blocks`, `packages`, `orders`, `subscriptions`, `bookings`, and an append-only `credit_ledger` + locked `credit_balances` counter, with the booking state machine + credit engine as SECURITY DEFINER RPCs (money tables have no write RLS policies). UI: client portal (balance, availability-driven slot picker with a free-form fallback, upcoming/history, buy-packages), trainer inbox + schedule + client-credit adjust, and a `/dashboard/scheduling` setup page (locations, weekly availability, packages, iCal feed URL). Stripe purchase → idempotent webhook credit grants. Per-trainer iCal feed. Verified: credit engine 23/23 (incl. a real 2-connection double-spend race), RLS/data 15/15 + 8/8, slot engine 10/10 + availability e2e 6/6, iCal 11/11 + 8/8 live, Stripe fulfillment 11/11. **Two gates before ship:** apply the migration to hosted Supabase + deploy (needs user authorization), and real Stripe test keys for the live purchase path (UI degrades to "Payments coming soon" until then).

- Location calendars (Frederick / Virginia) with independent availability, block-outs, shareable booking links
- Booking request → trainer approval/decline flow, with SMS/email/in-app notifications
- Session credit ledger + state machine (deduct on booking, restore on timely cancel, forfeit on late cancel/no-show, manual adjustments)
- Package products + Stripe Checkout; recurring subscriptions with auto-billing
- Client portal: upcoming/past appointments, sessions-remaining balance, request-a-session UI
- Trainer calendar page (replaces "Coming Soon"), booking-request inbox
- Google Calendar visibility: per-trainer iCal feed URL to subscribe in Google Calendar (Acuity-style; two-way API sync deferred to Phase 4)
- Import: legacy credit balances from Acuity per client

**Exit criteria:** a real client buys a package, books, cancels timely (credit restored), no-shows (credit forfeited) — all reflected in her app without the trainer touching a spreadsheet. Trainer can cancel Acuity + Square.

## Phase 2 — Coaching core (~3–4 weeks) → *the My PT Hub replacement, his #1 & #2 wants*

- Exercise library: import [docs/exercise-library-seed.json](exercise-library-seed.json) (127 exercises, 6 categories — already extracted from his strategy PDF); YouTube auto-suggest + manual link per exercise
- Workout builder: prescribed sets×reps×weight, reorderable superset/pairing groups (A1/A2 style)
- Client workout view + actuals logging: pre-filled prescribed values, per-set edits, last-session inline, offline-queued writes
- Check-in forms builder (text/number/scale/yes-no/photo, no question cap) with recurring schedules
- Check-in timeline: submission, photos, trainer reply, notes both directions; push/email reminders; overdue flags
- Trainer dashboard: check-in compliance, recent logs, overdue clients
- Progress history on client profile (weight, photos from check-ins)

**Exit criteria:** full online-coaching loop — assign program → client logs actuals (incl. offline) → client checks in with photo → trainer replies — end-to-end on the PWA.

**≈ MVP: Phases 0–2, ~8–10 weeks, landing September–early October 2026** — inside the 2–3-month expectation, launched in slow season.

## Phase 3 — Growth features (~2–3 weeks)

- Client tags/groups + mass email composer over SendGrid (template manager UI already exists — wire it up)
- One-off program sales: public product page → Stripe Checkout → auto-provisioned account + program
- Transactional notification polish (reminders for tomorrow's sessions, check-in nudges)
- Basic revenue/session reporting (replaces Reports "Coming Soon")

## Phase 4 — Later / post-launch

- Nutrition: meal plans + macro auto-lookup (USDA/Nutritionix), food logging in check-ins
- Multi-tenant GA: self-serve trainer onboarding, per-tenant Stripe Connect, tenant subscription billing ($39–49/mo flat benchmark; branded-PWA tier $79–99/mo), tenant admin
- Whatever the first month of real usage demands

---

## Standing risks & mitigations

| Risk | Mitigation |
|---|---|
| Multi-tenant complexity delays visible progress | Phase 0 is strictly time-boxed to 2 weeks; single-tenant assumptions allowed anywhere they're cheap to lift later, as long as data is scoped |
| Offline logging is genuinely hard | Scope = queued writes + optimistic UI for workout logs only, not full offline app |
| Stripe subscriptions + credit interplay | Subscriptions grant credit batches on each billing cycle — same ledger, one code path |
| Client's busy season (through ~mid-Aug) limits feedback | Phases 0–1 need little client input; batch questions for biweekly syncs; demo Phase 1 when slow season starts |
| YouTube suggest API quotas/keys | Fallback is paste-a-link, which he's happy with |
