# Build Phases — Hybrid Trainer Platform

**2026-07-03** · Tactical engineering companion to [roadmap.md](roadmap.md) (the strategic layer) and [PRD.md](PRD.md) (scope authority). Same phase numbering across all three. Timeline assumes part-time build cadence (~$300/mo engagement), MVP target 2–3 months, production rollout during the client's slow season (mid-August 2026 onward). Client sync every ~2 weeks.

## Where the codebase stands today

Working and kept: Firebase auth + roles, invitation flow (email/SMS via Cloud Functions), Twilio SMS + messaging service, SendGrid config + email template manager UI, trainer/client portal layouts, dashboards, emulator setup.
Stubbed and replaced by this plan: `/api/clients`, `/api/sessions`, `/api/invoices`, `/api/dashboard`, `/api/communications`; "Coming Soon" trainer pages (Calendar, Invoicing, Reports, Settings).
Dropped: Coinbase/crypto payments, PDF invoicing as the payment centerpiece (Stripe-first now), address/emergency-contact onboarding fields.

---

## Phase 0 — Foundation & re-architecture (~2 weeks)

The multi-tenant surgery, done once, before wiring any feature to the stubbed routes.

- `tenants` collection: branding (logo, colors, dark default), scheduling policies, locations
- Add `tenantId` scoping to all collections; rewrite `firestore.rules` around tenant isolation; update indexes
- Onboarding profile changes: add height/weight/goals/limitations/frequency; drop address requirements
- PWA shell: manifest, service worker, install prompt, offline write queue plumbing
- Stripe account activation + SDK wiring (test mode), webhook endpoint scaffold
- Prune dead scope (crypto payments) and align `docs/data-model.md` with the new schema

**Exit criteria:** existing auth/invite/messaging features still work under tenant scoping; PWA installs on a phone; Stripe test-mode charge succeeds.

## Phase 1 — Scheduling + credits engine (~3–4 weeks) → *the Acuity/Square replacement*

Recommended first feature phase: it fixes the live pain (Acuity's dead client app) for the in-person clients he has **today**, and builds the Stripe plumbing every later phase reuses. (Swappable with Phase 2 if the client prefers coaching first — confirm at next sync, PRD open question #9. Note: market-research §6's "lead with check-ins" is positioning advice — what to market — not a build-order constraint.)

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
